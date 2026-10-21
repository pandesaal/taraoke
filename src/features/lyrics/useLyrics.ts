import { useMemo } from "react";
import Lyric, { type Line } from "lrc-file-parser";
import { snapLinesToNotes, spreadCrowdedLines } from "../scoring/lyricNotes";
import type { Note } from "../scoring/referenceNotes";

// lrc-file-parser is only used to parse. Its built-in player runs on its own
// timer, so the current line is instead derived from the song clock to stay in
// sync with the backing track.
/**
 * Parsed lyrics, with lines too close together to read spread out. With the
 * song's notes, lines start exactly when their singing does.
 */
export function useLyrics(lrc: string, notes?: Note[]): Line[] {
	// Blank lines are kept: they clear the screen during instrumental breaks.
	return useMemo(() => {
		const lines = spreadCrowdedLines(new Lyric({ lyric: lrc, isRemoveBlankLine: false }).lines, notes ?? []);
		return notes ? snapLinesToNotes(lines, notes) : lines;
	}, [lrc, notes]);
}

/** Index of the line being sung at `timeMs`, or -1 before the first line. */
export function findCurrentLine(lines: Line[], timeMs: number): number {
	let low = 0;
	let high = lines.length - 1;
	let current = -1;
	while (low <= high) {
		const mid = (low + high) >> 1;
		if (lines[mid].time <= timeMs) {
			current = mid;
			low = mid + 1;
		} else {
			high = mid - 1;
		}
	}
	return current;
}
