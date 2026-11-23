import { describe, expect, test } from "vitest";
import { advance } from "./queueActions.ts";
import { DEFAULT_AUDIO, type RoomState } from "../shared/events.ts";

const item = (id: string) => ({ id, songId: `s-${id}`, title: id, artist: "", addedBy: "p1" });
export const room = (over: Partial<RoomState> = {}): RoomState => ({
	pin: "1234", name: "R", mode: "group", versus: true, queue: [], current: null, playback: null, lineup: null,
	audio: { ...DEFAULT_AUDIO }, guestLimit: 4, online: false, highlights: false, clipCount: 0, results: [], quiz: null, lyricsNudgeMs: 0,
	players: [
		{ id: "h", name: "Host", color: "#f00", role: "host", connected: true },
		{ id: "a", name: "A", color: "#0f0", role: "singer", connected: true },
		{ id: "b", name: "B", color: "#00f", role: "singer", connected: false },
	],
	...over,
});

describe("advance", () => {
	test("puts the next song on stage with a fresh lineup", () => {
		const state = room({ queue: [item("x"), item("y")] });
		advance(state);
		expect(state.current?.id).toBe("x");
		expect(state.queue.map((q) => q.id)).toEqual(["y"]);
		expect(state.playback?.status).toBe("loading");
		expect(state.lineup).toEqual({ queueItemId: "x", singers: ["a"] });
	});
	test("empties the stage when nothing is queued", () => {
		const state = room({ current: item("x") });
		advance(state);
		expect(state.current).toBeNull();
		expect(state.playback).toBeNull();
		expect(state.lineup).toBeNull();
	});
	test("a new song starts with no nudge", () => {
		const state = room({ queue: [item("x")], lyricsNudgeMs: 300 });
		advance(state);
		expect(state.lyricsNudgeMs).toBe(0);
	});
});
