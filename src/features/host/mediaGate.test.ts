import { expect, test } from "vitest";
import { LOAD_TIMEOUT_MS, mediaGate } from "./mediaGate";

test("no media is ready", () => expect(mediaGate(null, 0)).toBe("ready"));
test("an error fails", () => expect(mediaGate({ readyState: 0, error: true }, 0)).toBe("failed"));
test("enough data is ready", () => expect(mediaGate({ readyState: 4, error: false }, 10)).toBe("ready"));
test("waits before the timeout", () => expect(mediaGate({ readyState: 3, error: false }, 5000)).toBe("loading"));
test("after the timeout, some data is enough", () =>
	expect(mediaGate({ readyState: 3, error: false }, LOAD_TIMEOUT_MS)).toBe("ready"));
test("after the timeout, no data fails", () =>
	expect(mediaGate({ readyState: 1, error: false }, LOAD_TIMEOUT_MS)).toBe("failed"));
