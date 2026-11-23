import { describe, expect, test } from "vitest";
import { createOctaveFollower, nearestNoteMidi } from "./octave";

describe("createOctaveFollower", () => {
	test("moves a low voice up onto the notes", () => expect(createOctaveFollower().update(48, 60)).toBe(12));
	test("keeps the shift within the hysteresis", () => {
		const f = createOctaveFollower();
		f.update(48, 60);
		expect(f.update(55, 60)).toBe(12);
	});
	test("holds while silent", () => {
		const f = createOctaveFollower();
		f.update(48, 60);
		expect(f.update(null, 60)).toBe(12);
	});
	test("reset goes back to 0", () => {
		const f = createOctaveFollower();
		f.update(48, 60);
		f.reset();
		expect(f.update(null, null)).toBe(0);
	});
});

describe("nearestNoteMidi", () => {
	const notes = [{ startMs: 0, endMs: 1000, midi: 60 }, { startMs: 2000, endMs: 3000, midi: 64 }];
	test("the note being sung", () => expect(nearestNoteMidi(notes, 500)).toBe(60));
	test("the closest note in a gap", () => expect(nearestNoteMidi(notes, 1600)).toBe(64));
	test("none nearby", () => expect(nearestNoteMidi(notes, 10_000)).toBeNull());
});
