import { expect, test } from "vitest";
import { createPitchTrail, createReceivedTrail } from "./pitchTrail";

test("keeps points as sent", () => {
	const t = createReceivedTrail();
	t.add(0, 60, true);
	t.add(16, null, false);
	t.add(33, 61.4, true);
	expect(t.points()).toEqual([{ timeMs: 0, midi: 60 }, { timeMs: 16, midi: null }, { timeMs: 33, midi: 61.4 }]);
	expect(t.latestSung()).toEqual({ timeMs: 33, midi: 61.4 });
});
test("drops points older than 2 s", () => {
	const t = createReceivedTrail();
	t.add(0, 60, true);
	t.add(3000, 62, true);
	expect(t.points()).toEqual([{ timeMs: 3000, midi: 62 }]);
});

// Sings `midi` for `durMs` in ~60 fps readings, from `startMs`; returns the end time.
function sing(t: ReturnType<typeof createPitchTrail>, startMs: number, midi: number | null, durMs: number) {
	let ms = startMs;
	for (; ms < startMs + durMs; ms += 16) t.add(ms, midi, midi !== null);
	return ms;
}

test("follows a leap of more than half an octave", () => {
	const t = createPitchTrail();
	const ms = sing(t, 0, 60, 500);
	sing(t, ms, 69, 500);
	expect(t.latestSung()?.midi).toBeCloseTo(69);
});
test("a new phrase starts where it's sung, not in the last phrase's octave", () => {
	const t = createPitchTrail();
	let ms = sing(t, 0, 60, 500);
	ms = sing(t, ms, null, 1000);
	sing(t, ms, 70, 500);
	expect(t.latestSung()?.midi).toBeCloseTo(70);
});
test("ignores a brief octave slip", () => {
	const t = createPitchTrail();
	let ms = sing(t, 0, 60, 500);
	ms = sing(t, ms, 48, 100);
	expect(t.latestSung()?.midi).toBeCloseTo(60);
	sing(t, ms, 60, 100);
	expect(t.latestSung()?.midi).toBeCloseTo(60);
});
test("follows a held octave leap", () => {
	const t = createPitchTrail();
	const ms = sing(t, 0, 60, 500);
	sing(t, ms, 72, 500);
	expect(t.latestSung()?.midi).toBeCloseTo(72);
});
