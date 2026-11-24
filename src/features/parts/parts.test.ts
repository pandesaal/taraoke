import { expect, test } from "vitest";
import { ALL, nextTurn } from "./parts";

const lines = [0, 4000, 8000, 12000].map((time) => ({ time }));
const parts = ["a", "a", "b", ALL];
test("handoff coming up", () => expect(nextTurn(lines, parts, 4000)).toEqual({ part: "b", inMs: 4000 }));
test("too far away", () => expect(nextTurn(lines, parts, 1000)).toBeNull());
test("chorus next", () => expect(nextTurn(lines, parts, 9000)).toEqual({ part: ALL, inMs: 3000 }));
test("before the first line", () => expect(nextTurn(lines, parts, -3000)).toEqual({ part: "a", inMs: 3000 }));
test("nothing after the last", () => expect(nextTurn(lines, parts, 12500)).toBeNull());
