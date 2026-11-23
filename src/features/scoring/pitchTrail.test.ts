import { expect, test } from "vitest";
import { createReceivedTrail } from "./pitchTrail";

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
