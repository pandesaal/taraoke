import { describe, expect, test } from "vitest";
import { createOctaveFollower, nearestNoteMidi, octaveShiftFor } from "./octave";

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

describe("octaveShiftFor", () => {
	const notes = [64, 67, 69, 72, 76].map((midi) => ({ midi }));
	test("low voice on a high song goes up an octave", () => expect(octaveShiftFor({ lowMidi: 43, highMidi: 62 }, notes)).toBe(12));
	test("matching voice stays", () => expect(octaveShiftFor({ lowMidi: 55, highMidi: 74 }, notes)).toBe(0));
	test("no notes", () => expect(octaveShiftFor({ lowMidi: 43, highMidi: 62 }, [])).toBe(0));
});
