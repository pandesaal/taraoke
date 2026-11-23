// Whether the song can start: only the backing track gates it, never the video.

/** HTMLMediaElement.readyState values, without needing the DOM. */
export const HAVE_FUTURE_DATA = 3;
export const HAVE_ENOUGH_DATA = 4;
/** After this long, a track that can play at all is good enough; one that can't has failed. */
export const LOAD_TIMEOUT_MS = 20_000;

export interface MediaState {
	readyState: number;
	error: boolean;
}

export function mediaGate(primary: MediaState | null, waitedMs: number): "loading" | "ready" | "failed" {
	if (!primary) return "ready";
	if (primary.error) return "failed";
	if (primary.readyState >= HAVE_ENOUGH_DATA) return "ready";
	if (waitedMs < LOAD_TIMEOUT_MS) return "loading";
	return primary.readyState >= HAVE_FUTURE_DATA ? "ready" : "failed";
}
