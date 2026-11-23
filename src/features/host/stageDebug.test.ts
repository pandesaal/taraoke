import { describe, expect, test } from "vitest";
import { createDebugLog, readDebugFlag } from "./stageDebug";

describe("readDebugFlag", () => {
	test("?debug turns it on", () => expect(readDebugFlag("?debug", null)).toEqual({ on: true, store: "1" }));
	test("stays on from storage", () => expect(readDebugFlag("", "1")).toEqual({ on: true, store: "1" }));
	test("?debug=off turns it off", () => expect(readDebugFlag("?debug=off", "1")).toEqual({ on: false, store: null }));
	test("off by default", () => expect(readDebugFlag("?pin=123", null)).toEqual({ on: false, store: null }));
});

describe("createDebugLog", () => {
	test("keeps entries with their kind and time", () => {
		const log = createDebugLog(10, () => 1234.6);
		log.add("line", { line: 3, lateMs: 12 });
		expect(log.entries()).toEqual([{ at: 1235, kind: "line", line: 3, lateMs: 12 }]);
	});
	test("drops the oldest past the limit", () => {
		const log = createDebugLog(2, () => 0);
		for (const n of [1, 2, 3]) log.add("x", { n });
		expect(log.entries().map((e) => e.n)).toEqual([2, 3]);
	});
	test("text is one JSON entry per line", () => {
		const log = createDebugLog(10, () => 5);
		log.add("gap", { ms: 140 });
		log.add("gap", { ms: 200 });
		expect(log.text()).toBe('{"at":5,"kind":"gap","ms":140}\n{"at":5,"kind":"gap","ms":200}');
	});
});
