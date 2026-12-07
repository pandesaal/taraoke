import { expect, test } from "vitest";
import { cleanSingerUpdate } from "./singerUpdate.ts";

const update = { queueItemId: "q1", timeMs: 50, midi: 61, score: 40, sang: true, micOn: true, level: 0.2, points: [[33, 60], [50, null]], octaveShift: -12 };

test("keeps a good update and stamps the sender", () => {
	expect(cleanSingerUpdate(update, "p1")).toEqual({ ...update, playerId: "p1" });
});
test("drops an update that isn't one", () => {
	expect(cleanSingerUpdate(null, "p1")).toBeNull();
	expect(cleanSingerUpdate({ ...update, queueItemId: 5 }, "p1")).toBeNull();
	expect(cleanSingerUpdate({ ...update, timeMs: "x" }, "p1")).toBeNull();
});
test("keeps only well-formed points, at most 300", () => {
	const points = [[1, 60], "x", [2, "61"], [Number.NaN, 60], [3, null], ...Array.from({ length: 400 }, (_, i) => [i, 60])];
	const cleaned = cleanSingerUpdate({ ...update, points }, "p1");
	expect(cleaned?.points).toHaveLength(300);
	expect(cleaned?.points?.[299]).toEqual([399, 60]);
	expect(cleanSingerUpdate({ ...update, points: "oops" }, "p1")?.points).toBeUndefined();
});
test("drops a shift that isn't whole octaves within 4", () => {
	expect(cleanSingerUpdate({ ...update, octaveShift: "12" }, "p1")?.octaveShift).toBeUndefined();
	expect(cleanSingerUpdate({ ...update, octaveShift: 7 }, "p1")?.octaveShift).toBeUndefined();
	expect(cleanSingerUpdate({ ...update, octaveShift: 60 }, "p1")?.octaveShift).toBeUndefined();
});
test("clamps the score and makes bad pitch silence", () => {
	const cleaned = cleanSingerUpdate({ ...update, score: 400, midi: "61", sang: "yes" }, "p1");
	expect(cleaned).toMatchObject({ score: 100, midi: null, sang: false });
});
