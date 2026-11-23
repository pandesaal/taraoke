import { expect, test } from "vitest";
import { stampAt } from "./playbackClock.ts";

test("keeps a close timestamp", () => expect(stampAt(4900, 5000)).toBe(4900));
test("old clients send 0", () => expect(stampAt(0, 5000)).toBe(5000));
test("too far off", () => expect(stampAt(2000, 5000)).toBe(5000));
test("not a number", () => expect(stampAt(NaN, 5000)).toBe(5000));
