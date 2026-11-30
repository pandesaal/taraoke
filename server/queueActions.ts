// Changes to what's on stage, kept free of sockets so they can be tested.
import type { RoomState } from "../shared/events.ts";

export function shuffled<T>(items: T[]): T[] {
	const copy = [...items];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

/** Stops whatever is on stage and puts the next song from the queue there. */
export function advance(state: RoomState) {
	state.current = state.queue.shift() ?? null;
	state.lyricsNudgeMs = 0;
	const current = state.current;
	state.playback = current
		? { status: "loading", positionMs: 0, at: Date.now(), rate: 1, durationMs: null, attempt: 0, skipped: [] }
		: null;
	// Everyone who's here is picked to sing; they can opt out before it starts.
	state.lineup = current
		? {
				queueItemId: current.id,
				singers: shuffled(state.players.filter((p) => p.role === "singer" && p.connected).map((p) => p.id)),
			}
		: null;
}

/** Ends the song on stage without playing the next one; the queue stays as it is. */
export function stopCurrent(state: RoomState) {
	state.current = null;
	state.playback = null;
	state.lineup = null;
	state.lyricsNudgeMs = 0;
}
