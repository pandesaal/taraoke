// Looks up real, time-synced lyrics on LRCLIB (https://lrclib.net), a free
// public lyrics database. Much more accurate than transcribing sung vocals, so
// Whisper is only used when a song isn't listed.

const API = "https://lrclib.net/api/search";
const TIMEOUT_MS = 10_000;
// Music videos often have an intro or outro, so they can run longer than the
// studio track, but rarely shorter.
const MAX_SHORTER_SECONDS = 10;
const MAX_LONGER_SECONDS = 120;

interface LrclibTrack {
	trackName: string;
	artistName: string;
	duration: number;
	instrumental: boolean;
	syncedLyrics: string | null;
}

export interface FoundLyrics {
	lrc: string;
	trackName: string;
	artistName: string;
	/** Length of the studio track the timings belong to, in seconds. */
	duration: number;
}

/** Removes things like "(Official Music Video)" or "[Lyrics]" from a title. */
export function cleanTitle(title: string) {
	return title
		.replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
		.replace(/\b(official|music|lyric|lyrics|video|audio|hd|4k|mv)\b/gi, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** Lowercase letters and digits only, for comparing names loosely. */
function normalize(text: string) {
	return cleanTitle(text)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
}

/** Free-text search returns loose matches, so check the names really match. */
function namesMatch(wanted: string, found: string) {
	const a = normalize(wanted);
	const b = normalize(found);
	return a !== "" && b !== "" && (a === b || a.includes(b) || b.includes(a));
}

async function search(params: Record<string, string>): Promise<LrclibTrack[]> {
	const response = await fetch(`${API}?${new URLSearchParams(params)}`, {
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!response.ok) return [];
	return response.json();
}

/**
 * Finds synced lyrics for a song, or null when none are listed or LRCLIB is
 * unreachable. `duration` is the uploaded video's length in seconds.
 */
export async function findSyncedLyrics(title: string, artist: string, duration: number): Promise<FoundLyrics | null> {
	let track = cleanTitle(title);
	// A title like "Up Dharma Down - Tadhana" without an artist: split it.
	if (!artist && track.includes(" - ")) {
		const [first, ...rest] = track.split(" - ");
		artist = first;
		track = rest.join(" - ");
	}
	if (!track) return null;

	const queries: Record<string, string>[] = artist
		? [{ track_name: track, artist_name: artist }, { q: `${track} ${artist}` }]
		: [{ q: track }];
	for (const query of queries) {
		let results: LrclibTrack[];
		try {
			results = await search(query);
		} catch {
			return null; // Offline or LRCLIB is down.
		}
		const best = results
			.filter((r) => r.syncedLyrics && !r.instrumental)
			.filter((r) => namesMatch(track, r.trackName) && (!artist || namesMatch(artist, r.artistName)))
			.filter((r) => duration - r.duration >= -MAX_SHORTER_SECONDS && duration - r.duration <= MAX_LONGER_SECONDS)
			.sort((a, b) => Math.abs(duration - a.duration) - Math.abs(duration - b.duration))[0];
		if (best) {
			return {
				lrc: best.syncedLyrics!,
				trackName: best.trackName,
				artistName: best.artistName,
				duration: best.duration,
			};
		}
	}
	return null;
}

// --- Aligning the studio timings to the uploaded video ---

const FRAME_SECONDS = 0.1;
const OFFSET_STEP_FRAMES = 1;
const MIN_OFFSET_SECONDS = -5;

function parseLineStarts(lrc: string): number[] {
	const starts: number[] = [];
	for (const line of lrc.split("\n")) {
		const match = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
		if (match && match[3].trim()) starts.push(Number(match[1]) * 60 + Number(match[2]));
	}
	return starts;
}

/** 1 where the vocal stem has singing, 0 elsewhere, at 10 frames per second. */
function vocalActivity(vocals: Float32Array, sampleRate: number): Uint8Array {
	const frameSize = Math.round(sampleRate * FRAME_SECONDS);
	const frames = Math.floor(vocals.length / frameSize);
	const energy = new Float32Array(frames);
	for (let f = 0; f < frames; f++) {
		let sum = 0;
		for (let i = f * frameSize; i < (f + 1) * frameSize; i++) sum += vocals[i] * vocals[i];
		energy[f] = Math.sqrt(sum / frameSize);
	}
	// Separation leaves a little bleed in the vocal stem, so "singing" means
	// clearly louder than the quiet parts of the track.
	const sorted = [...energy].sort((a, b) => a - b);
	const quiet = sorted[Math.floor(frames * 0.2)] ?? 0;
	const loud = sorted[Math.floor(frames * 0.95)] ?? 0;
	const threshold = quiet + (loud - quiet) * 0.25;
	return Uint8Array.from(energy, (e) => (e > threshold ? 1 : 0));
}

/**
 * Finds how many seconds to shift the lyrics so each line starts when the
 * singing does: lines should start where the vocals turn on after a pause.
 */
export function findLyricsOffset(lrc: string, vocals: Float32Array, sampleRate: number, trackDuration: number): number {
	const starts = parseLineStarts(lrc).map((s) => Math.round(s / FRAME_SECONDS));
	const activity = vocalActivity(vocals, sampleRate);
	if (starts.length < 3 || activity.length === 0) return 0;

	const videoDuration = activity.length * FRAME_SECONDS;
	const maxOffset = Math.max(0, videoDuration - trackDuration) + 5;
	const at = (frame: number) => activity[frame] ?? 0;
	const score = (offset: number) => {
		let total = 0;
		for (const start of starts) {
			const s = start + offset;
			let after = 0;
			let before = 0;
			for (let i = 0; i < 10; i++) after += at(s + i); // first second of the line
			for (let i = 1; i <= 5; i++) before += at(s - i); // half second before it
			total += after / 10 - before / 5;
		}
		return total / starts.length;
	};

	const zero = score(0);
	let best = 0;
	let bestScore = zero;
	const from = Math.round(MIN_OFFSET_SECONDS / FRAME_SECONDS);
	const to = Math.round(maxOffset / FRAME_SECONDS);
	for (let offset = from; offset <= to; offset += OFFSET_STEP_FRAMES) {
		const value = score(offset);
		if (value > bestScore) {
			bestScore = value;
			best = offset;
		}
	}
	// Only move the lyrics when the evidence is clearly better than not moving them.
	return bestScore - zero > 0.1 ? best * FRAME_SECONDS : 0;
}

function formatTime(seconds: number) {
	const minutes = Math.floor(seconds / 60);
	const rest = seconds - minutes * 60;
	return `${String(minutes).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}`;
}

/** Shifts every timestamp in an LRC file, dropping lines that would start before 0. */
export function shiftLrc(lrc: string, seconds: number): string {
	if (seconds === 0) return lrc.trim() + "\n";
	const lines: string[] = [];
	for (const line of lrc.split("\n")) {
		const match = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
		if (!match) continue;
		const time = Number(match[1]) * 60 + Number(match[2]) + seconds;
		if (time < 0) continue;
		lines.push(`[${formatTime(time)}]${match[3]}`);
	}
	return lines.join("\n") + "\n";
}
