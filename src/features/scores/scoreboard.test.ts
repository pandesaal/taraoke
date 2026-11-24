import { expect, test } from "vitest";
import { scoreboardRows } from "./scoreboard";

const s = (id: string, score: number, receivedAt: number) => ({ id, score, receivedAt });
test("top 5 by score, quiet singers kept but inactive", () => {
	const rows = scoreboardRows([s("a", 10, 0), s("b", 50, 9000), s("c", 30, 9000), s("d", 5, 9000), s("e", 1, 9000), s("f", 0, 9000)], 10_000);
	expect(rows.map((r) => r.id)).toEqual(["b", "c", "a", "d", "e"]);
	expect(rows.find((r) => r.id === "a")?.active).toBe(false);
	expect(rows.find((r) => r.id === "b")?.active).toBe(true);
});
