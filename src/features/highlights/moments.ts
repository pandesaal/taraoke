// When to record highlights: the song's choruses (preset moments), announced with a 3-2-1.
import { chorusTimes } from "../parts/parts";

export interface Moment {
	startMs: number;
	endMs: number;
	/** Preset: a chorus, with a countdown. Hype (stage 16): detected live, no countdown. */
	kind: "preset" | "hype";
}

const MIN_CLIP_MS = 8000;
const MAX_CLIP_MS = 20_000;
export const MAX_CLIPS_PER_SONG = 4;
// Choruses come first but leave at least one clip for a detected hype moment.
const MAX_PRESETS = MAX_CLIPS_PER_SONG - 1;
// Starts a little before the chorus, so the first word is in the clip.
const LEAD_MS = 500;
const REPEAT_MS = 45_000;
/** The countdown runs this long before a preset moment. */
export const COUNTDOWN_MS = 3000;

export function presetMoments(lines: { time: number; text: string }[]): Moment[] {
	const moments: Moment[] = [];
	// A long chorus (sung over and over at the end) gives a moment every REPEAT_MS.
	const starts = chorusTimes(lines).flatMap(([start, end]) => {
		const times: [number, number][] = [];
		for (let at = start; at === start || at + MIN_CLIP_MS <= end; at += REPEAT_MS) times.push([at, end]);
		return times;
	});
	for (const [chorusStart, chorusEnd] of starts) {
		const startMs = Math.max(0, chorusStart - LEAD_MS);
		const endMs = startMs + Math.min(MAX_CLIP_MS, Math.max(MIN_CLIP_MS, chorusEnd - startMs));
		const last = moments[moments.length - 1];
		// Overlapping clips become one, still at most MAX_CLIP_MS long.
		if (last && startMs <= last.endMs) last.endMs = Math.min(last.startMs + MAX_CLIP_MS, Math.max(last.endMs, endMs));
		else moments.push({ startMs, endMs, kind: "preset" });
	}
	return moments.slice(0, MAX_PRESETS);
}
