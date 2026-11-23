import { expect, test } from "vitest";
import { spreadCrowdedLines } from "./lyricNotes";

const line = (time: number, text: string) => ({ time, text, extendedLyrics: [] });
const times = (lines: { time: number }[]) => lines.map((l) => l.time);

test("a quick line after a short one stays where it's sung", () => {
	// All I Want For Christmas Is You: "Yeah", then the verse 0.6 s later.
	const lines = [line(88800, "Yeah"), line(89400, "I don't want a lot for Christmas"), line(92760, "There is just one thing I need")];
	expect(times(spreadCrowdedLines(lines, []))).toEqual([88800, 89400, 92760]);
});

test("lines stamped at nearly the same time are spread out", () => {
	const lines = [line(10000, "one"), line(10100, "two"), line(10200, "three"), line(16000, "four")];
	expect(times(spreadCrowdedLines(lines, []))).toEqual([10000, 12000, 14000, 16000]);
});
