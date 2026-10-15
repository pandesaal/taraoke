import { useMemo } from "react";
import Lyric, { type Line } from "lrc-file-parser";

// lrc-file-parser is only used to parse. Its built-in player runs on its own
// timer, so the current line is instead derived from the song clock to stay in
// sync with the backing track.
export function useLyrics(lrc: string): Line[] {
	// Blank lines are kept: they clear the screen during instrumental breaks.
	return useMemo(() => new Lyric({ lyric: lrc, isRemoveBlankLine: false }).lines, [lrc]);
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
