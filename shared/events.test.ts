import { expect, test } from "vitest";
import { nudgeLyrics } from "./events.ts";

test("steps", () => expect(nudgeLyrics(0, 100)).toBe(100));
test("rounds to the step", () => expect(nudgeLyrics(0, 130)).toBe(100));
test("clamps", () => expect(nudgeLyrics(1950, 100)).toBe(2000));
test("clamps earlier too", () => expect(nudgeLyrics(-2000, -100)).toBe(-2000));
