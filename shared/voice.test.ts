import { expect, test } from "vitest";
import { parseVoiceRange } from "./voice.ts";

test("valid", () => expect(parseVoiceRange({ lowMidi: 43, highMidi: 62 })).toEqual({ lowMidi: 43, highMidi: 62 }));
test("too narrow", () => expect(parseVoiceRange({ lowMidi: 60, highMidi: 63 })).toBeNull());
test("out of range", () => expect(parseVoiceRange({ lowMidi: 10, highMidi: 62 })).toBeNull());
test("junk", () => expect(parseVoiceRange("x")).toBeNull());
