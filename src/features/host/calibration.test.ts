import { expect, test } from "vitest";
import { tapOffsetMs } from "./calibration";

const beats = Array.from({ length: 8 }, (_, i) => i * 600);
test("steady taps", () => expect(tapOffsetMs(beats, beats.map((b) => b + 120))).toBe(120));
test("ignores an outlier", () =>
	expect(tapOffsetMs(beats, [...beats.slice(0, 6).map((b) => b + 100), 4200 + 290 + 600])).toBe(100));
test("too few taps", () => expect(tapOffsetMs(beats, [120, 720, 1320])).toBeNull());
test("never negative", () => expect(tapOffsetMs(beats, beats.map((b) => b - 50))).toBe(0));
