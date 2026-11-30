import { expect, test } from "vitest";
import { stableNote } from "./stableNote";

const around = (midi: number, n: number) => Array.from({ length: n }, (_, i) => midi + (i % 2 ? 0.3 : -0.3));
test("held note", () => expect(stableNote(around(48, 15))).toBe(48));
test("not long enough", () => expect(stableNote(around(48, 14))).toBeNull());
test("wobbly", () => expect(stableNote([...around(48, 10), 52, 44, 48, 50, 46])).toBeNull());
