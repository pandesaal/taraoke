import { expect, test } from "vitest";
import { readUpdatePoints } from "./singerPoints";

test("uses the batch", () =>
	expect(readUpdatePoints({ timeMs: 50, midi: 61, points: [[33, 60], [50, 61]] })).toEqual([[33, 60], [50, 61]]));
test("old phones send one sample", () => expect(readUpdatePoints({ timeMs: 50, midi: 61 })).toEqual([[50, 61]]));
