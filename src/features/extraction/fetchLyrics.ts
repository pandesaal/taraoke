// Looks up real, time-synced lyrics on LRCLIB (https://lrclib.net), a free public lyrics database.

const API = "https://lrclib.net/api/search";
const TIMEOUT_MS = 10_000;
// Music videos often have an intro or outro, so they can run longer than the studio track, but rarely shorter.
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

// Different versions of a song are only compared against the vocals up to this many.
const MAX_CANDIDATES = 8;

/** Finds synced lyrics for a song: every listed version that could fit, closest in length first. */
export async function findSyncedLyrics(title: string, artist: string, duration: number): Promise<FoundLyrics[]> {
	let track = cleanTitle(title);
	// A title like "Up Dharma Down - Tadhana" without an artist: split it.
	if (!artist && track.includes(" - ")) {
		const [first, ...rest] = track.split(" - ");
		artist = first;
		track = rest.join(" - ");
	}
	if (!track) return [];

	const queries: Record<string, string>[] = artist
		? [{ track_name: track, artist_name: artist }, { q: `${track} ${artist}` }]
		: [{ q: track }];
	for (const query of queries) {
		let results: LrclibTrack[];
		try {
			results = await search(query);
		} catch {
			return []; // Offline or LRCLIB is down.
		}
		const matches = results
			.filter((r) => r.syncedLyrics && !r.instrumental)
			.filter((r) => namesMatch(track, r.trackName) && (!artist || namesMatch(artist, r.artistName)))
			.filter((r) => duration - r.duration >= -MAX_SHORTER_SECONDS && duration - r.duration <= MAX_LONGER_SECONDS)
			.sort((a, b) => Math.abs(duration - a.duration) - Math.abs(duration - b.duration));
		// Many entries are the same lyrics listed under different albums.
		const seen = new Set<string>();
		const candidates: FoundLyrics[] = [];
		for (const r of matches) {
			const lrc = r.syncedLyrics!;
			if (seen.has(lrc)) continue;
			seen.add(lrc);
			candidates.push({ lrc, trackName: r.trackName, artistName: r.artistName, duration: r.duration });
		}
		if (candidates.length > 0) return candidates.slice(0, MAX_CANDIDATES);
	}
	return [];
}

// --- Aligning the studio timings to the uploaded video ---
//
// LRCLIB timings belong to the studio track. A music video often differs by more
// than a constant offset: an intro, a skit or pause in the middle, a cut or
// extended section, a long outro. So each line is moved to where the singing
// starts in the video's vocals, with the offset allowed to change between lines
// (where an edit happened) but penalised, so it only does when the vocals
// clearly say so.

const FRAME_SECONDS = 0.1;
// Search range for the offset, relative to the extra length of the video.
const MIN_OFFSET_SECONDS = -10;
const EXTRA_OFFSET_SECONDS = 30;
// LRC timestamps are a little loose; the offset can drift by up to this much per line for a small cost...
const DRIFT_FRAMES = 5;
const DRIFT_COST = 0.04;
// ...while a bigger jump (an edit in the video) costs about two lines' worth of evidence.
const JUMP_COST = 1.5;
// An upload this close in length to the studio track is that recording (e.g. an MP3), with no edits:
// only a small constant offset, no jumps. Dense vocals (rap) otherwise "fit" anywhere.
const SAME_RECORDING_SECONDS = 5;
const SAME_RECORDING_OFFSET_SECONDS = 1.5;

/** Whether an upload of `uploadSeconds` is the studio recording the lyrics were timed to. */
export const isSameRecording = (found: FoundLyrics, uploadSeconds: number) =>
	Math.abs(uploadSeconds - found.duration) <= SAME_RECORDING_SECONDS;
// How much of a line is checked for singing.
const MAX_LINE_CHECK_FRAMES = 40;

interface LrcEntry {
	time: number;
	text: string;
}

function parseLrc(lrc: string): LrcEntry[] {
	const entries: LrcEntry[] = [];
	for (const line of lrc.split("\n")) {
		const match = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
		if (match) entries.push({ time: Number(match[1]) * 60 + Number(match[2]), text: match[3].trim() });
	}
	return entries.sort((a, b) => a.time - b.time);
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
	// Separation leaves a little bleed in the vocal stem, so "singing" means clearly louder than the quiet parts of the track.
	const sorted = [...energy].sort((a, b) => a - b);
	const quiet = sorted[Math.floor(frames * 0.2)] ?? 0;
	const loud = sorted[Math.floor(frames * 0.95)] ?? 0;
	const threshold = quiet + (loud - quiet) * 0.25;
	return Uint8Array.from(energy, (e) => (e > threshold ? 1 : 0));
}

/** Aligns each lyrics version to the vocals and returns the best fit, or null. */
export function bestAlignedLyrics(
	candidates: FoundLyrics[],
	vocals: Float32Array,
	sampleRate: number,
): { lrc: string; found: FoundLyrics } | null {
	const activity = vocalActivity(vocals, sampleRate);
	let best: { lrc: string; found: FoundLyrics; fit: number } | null = null;
	for (const found of candidates) {
		const { lrc, fit } = align(found.lrc, activity, found.duration);
		if (!best || fit > best.fit) best = { lrc, found, fit };
	}
	return best && { lrc: best.lrc, found: best.found };
}

/** Aligns studio-timed lyrics to the video's vocals, line by line; `fit` is how well they match. */
function align(lrc: string, activity: Uint8Array, trackDuration: number): { lrc: string; fit: number } {
	const entries = parseLrc(lrc);
	const sung = entries.filter((entry) => entry.text);
	if (sung.length < 3 || activity.length === 0) return { lrc: formatLrc(entries), fit: 0 };

	const prefix = new Uint32Array(activity.length + 1);
	activity.forEach((active, i) => (prefix[i + 1] = prefix[i] + active));
	/** Fraction of frames from `from` (inclusive) to `to` (exclusive) with singing. */
	const activeIn = (from: number, to: number) => {
		const a = Math.min(Math.max(from, 0), activity.length);
		const b = Math.min(Math.max(to, 0), activity.length);
		return to > from ? (prefix[b] - prefix[a]) / (to - from) : 0;
	};

	const starts = sung.map((entry) => Math.round(entry.time / FRAME_SECONDS));
	const checkLengths = starts.map((start, i) =>
		Math.max(5, Math.min(MAX_LINE_CHECK_FRAMES, (starts[i + 1] ?? start + MAX_LINE_CHECK_FRAMES) - start - 2)),
	);
	// How well line `i` fits at `offset`: silent just before, singing through it.
	const fit = (i: number, offset: number) => {
		const s = starts[i] + offset;
		const onset = activeIn(s, s + 10) - activeIn(s - 5, s);
		return onset + activeIn(s, s + checkLengths[i]);
	};

	const videoDuration = activity.length * FRAME_SECONDS;
	const sameRecording = Math.abs(videoDuration - trackDuration) <= SAME_RECORDING_SECONDS;
	const jumpCost = sameRecording ? Infinity : JUMP_COST;
	const minOffset = Math.round((sameRecording ? -SAME_RECORDING_OFFSET_SECONDS : MIN_OFFSET_SECONDS) / FRAME_SECONDS);
	const maxOffset = Math.round(
		(sameRecording
			? SAME_RECORDING_OFFSET_SECONDS
			: Math.max(0, videoDuration - trackDuration) + EXTRA_OFFSET_SECONDS) / FRAME_SECONDS,
	);
	const states = maxOffset - minOffset + 1;

	// Viterbi: best total fit for each offset of the current line, and where it came from.
	let previous = new Float64Array(states);
	for (let o = 0; o < states; o++) previous[o] = fit(0, o + minOffset);
	const from: Int32Array[] = [];
	for (let i = 1; i < sung.length; i++) {
		let bestAny = 0;
		for (let o = 1; o < states; o++) if (previous[o] > previous[bestAny]) bestAny = o;
		const current = new Float64Array(states);
		const back = new Int32Array(states);
		for (let o = 0; o < states; o++) {
			let best = bestAny;
			let bestValue = previous[bestAny] - jumpCost;
			for (let d = -DRIFT_FRAMES; d <= DRIFT_FRAMES; d++) {
				const p = o + d;
				if (p < 0 || p >= states) continue;
				const value = previous[p] - DRIFT_COST * Math.abs(d);
				if (value > bestValue) {
					bestValue = value;
					best = p;
				}
			}
			current[o] = bestValue + fit(i, o + minOffset);
			back[o] = best;
		}
		from.push(back);
		previous = current;
	}

	let state = 0;
	for (let o = 1; o < states; o++) if (previous[o] > previous[state]) state = o;
	const offsets = new Array<number>(sung.length);
	for (let i = sung.length - 1; i >= 0; i--) {
		offsets[i] = state + minOffset;
		if (i > 0) state = from[i - 1][state];
	}

	// Only move the lyrics when the vocals clearly fit better than the studio timings.
	let unshifted = 0;
	let aligned = 0;
	sung.forEach((_, i) => {
		unshifted += fit(i, 0);
		aligned += fit(i, offsets[i]);
	});
	if (aligned - unshifted < 0.1 * sung.length) return { lrc: formatLrc(entries), fit: unshifted / sung.length };

	// Blank lines (which clear the screen) move with the line before them.
	const shifted: LrcEntry[] = [];
	let line = -1;
	for (const entry of entries) {
		if (entry.text) line++;
		const offset = offsets[Math.max(line, 0)] * FRAME_SECONDS;
		const time = entry.time + offset;
		// Lines of a section the video cut out end up behind the previous line; drop them.
		if (time < 0 || (shifted.length > 0 && time <= shifted[shifted.length - 1].time)) continue;
		shifted.push({ time, text: entry.text });
	}
	return { lrc: formatLrc(shifted), fit: aligned / sung.length };
}

function formatTime(seconds: number) {
	const minutes = Math.floor(seconds / 60);
	const rest = seconds - minutes * 60;
	return `${String(minutes).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}`;
}

function formatLrc(entries: LrcEntry[]): string {
	return entries.map((entry) => `[${formatTime(entry.time)}]${entry.text}`).join("\n") + "\n";
}
