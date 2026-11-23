// Background clips for songs with no video of their own (audio uploads, like an MP3).
import type { BackgroundClip } from "../../shared/backgrounds";
import { SERVER_URL } from "../lib/serverUrl";

const API = `${SERVER_URL}/api/backgrounds`;

let clips: Promise<BackgroundClip[]> | null = null;

/** The clips in the bucket. Empty when there are none or they can't be fetched. */
export function fetchBackgrounds(): Promise<BackgroundClip[]> {
	clips ??= fetch(API)
		.then((response) => (response.ok ? (response.json() as Promise<BackgroundClip[]>) : []))
		.catch(() => [])
		.then((list) => {
			// Try again next time if it came back empty.
			if (list.length === 0) clips = null;
			return list;
		});
	return clips;
}

/** A clip placed on the song's timeline. */
export interface BackgroundSegment {
	src: string;
	startMs: number;
	durationMs: number;
}

/** Random numbers from a seed: the same seed gives the same order. */
function seeded(seed: string) {
	let state = 0;
	for (const char of seed) state = (Math.imul(state, 31) + char.charCodeAt(0)) | 0;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * The clips to play behind a song of `songMs`: one long enough for the whole song if there is one,
 * else shuffled clips back to back, none repeating until all have played.
 */
export function planBackground(all: BackgroundClip[], seed: string, songMs: number): BackgroundSegment[] {
	if (all.length === 0 || !(songMs > 0)) return [];
	const random = seeded(seed);
	const order = [...all];
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}
	const src = (clip: BackgroundClip) => `${API}/${encodeURIComponent(clip.name)}`;
	const long = order.find((clip) => clip.durationMs >= songMs);
	if (long) return [{ src: src(long), startMs: 0, durationMs: long.durationMs }];

	const segments: BackgroundSegment[] = [];
	for (let at = 0, i = 0; at < songMs; i++) {
		const clip = order[i % order.length];
		segments.push({ src: src(clip), startMs: at, durationMs: clip.durationMs });
		at += clip.durationMs;
	}
	return segments;
}
