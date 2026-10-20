// Ties the reference notes to the lyrics: only notes sung while a lyric line is
// on screen are shown and scored. Elsewhere (intros, instrumental breaks) the
// vocal stem only has music bleed and ad-libs, which the singer can't follow.
import type { Line } from "lrc-file-parser";
import type { Note } from "./referenceNotes";

// Singers often come in a little before a line's timestamp.
const EARLY_START_MS = 300;
// How long the last line stays sung when nothing follows it.
const LAST_LINE_MS = 10000;

/** Lines like "♪" or "" mark breaks rather than words to sing. */
function isSung(line: Line) {
	return /[\p{L}\p{N}]/u.test(line.text);
}

/** Time ranges where a lyric line is being sung. */
function lyricSpans(lines: Line[]): { startMs: number; endMs: number }[] {
	return lines.flatMap((line, i) =>
		isSung(line)
			? [{ startMs: line.time - EARLY_START_MS, endMs: lines[i + 1]?.time ?? line.time + LAST_LINE_MS }]
			: [],
	);
}

/** The notes that are mostly sung while a lyric line is on screen. */
export function notesForLyrics(notes: Note[], lines: Line[]): Note[] {
	const spans = lyricSpans(lines);
	// Lyrics without timings (or none at all) can't be matched; keep every note.
	if (spans.length === 0) return notes;

	return notes.filter((note) => {
		// Summed over spans, since a note often carries on across a line change.
		let overlap = 0;
		for (const span of spans) {
			overlap += Math.max(0, Math.min(note.endMs, span.endMs) - Math.max(note.startMs, span.startMs));
		}
		return overlap >= (note.endMs - note.startMs) / 2;
	});
}

// A line is moved to a note start at most this far from its timestamp.
const SNAP_WINDOW_MS = 800;
// A note after a pause this long starts a phrase, where a line most likely begins.
const PHRASE_GAP_MS = 150;
// How much closer than a phrase start a mid-phrase note must be to win.
const PHRASE_PREFERENCE_MS = 550;

/**
 * Moves each sung line to start exactly when its singing does, as found in the
 * notes. Lyric timings come from LRCLIB (or Whisper) and are only roughly right;
 * the notes come straight from the video's vocals, so this makes lyrics and
 * note bars agree.
 */
export function snapLinesToNotes(lines: Line[], notes: Note[]): Line[] {
	if (notes.length === 0) return lines;
	const snapped: Line[] = [];
	lines.forEach((line, i) => {
		const previousTime = snapped[snapped.length - 1]?.time ?? -Infinity;
		const nextTime = lines[i + 1]?.time ?? Infinity;
		let time = line.time;
		if (isSung(line)) {
			let bestCost = Infinity;
			notes.forEach((note, n) => {
				const distance = Math.abs(note.startMs - line.time);
				// Stay in order: never jump past a neighbouring line.
				if (distance > SNAP_WINDOW_MS || note.startMs <= previousTime || note.startMs >= nextTime) return;
				const phraseStart = n === 0 || note.startMs - notes[n - 1].endMs >= PHRASE_GAP_MS;
				const cost = distance - (phraseStart ? PHRASE_PREFERENCE_MS : 0);
				if (cost < bestCost) {
					bestCost = cost;
					time = note.startMs;
				}
			});
		}
		snapped.push({ ...line, time: Math.max(time, previousTime + 1) });
	});
	return snapped;
}

// Without notes, a line wipes across in this long (or until the next line, if sooner).
const DEFAULT_LINE_WIPE_MS = 4000;

/**
 * How much of line `index` has been sung at `timeMs`, from 0 to 1, for the
 * karaoke wipe. Follows the line's notes, so the wipe pauses when the singing does.
 */
export function lineProgress(lines: Line[], notes: Note[], index: number, timeMs: number): number {
	const line = lines[index];
	if (!line) return 0;
	const startMs = line.time;
	const endMs = lines[index + 1]?.time ?? startMs + LAST_LINE_MS;
	let total = 0;
	let sung = 0;
	for (const note of notes) {
		if (note.endMs <= startMs) continue;
		if (note.startMs >= endMs) break;
		const from = Math.max(note.startMs, startMs);
		const to = Math.min(note.endMs, endMs);
		total += to - from;
		sung += Math.max(0, Math.min(timeMs, to) - from);
	}
	const progress = total > 0 ? sung / total : (timeMs - startMs) / Math.min(endMs - startMs, DEFAULT_LINE_WIPE_MS);
	return Math.min(1, Math.max(0, progress));
}
