// When the host's playback report was true, on the server's clock.

/** A reported time further than this from the server's clock is ignored (e.g. clock sync not done yet). */
export const MAX_CLOCK_SKEW_MS = 1000;

/** The host's own timestamp (already on the server clock) when believable, else the server's arrival time. */
export function stampAt(reportedAt: number, serverNow: number): number {
	return Number.isFinite(reportedAt) && reportedAt > 0 && Math.abs(reportedAt - serverNow) <= MAX_CLOCK_SKEW_MS
		? reportedAt
		: serverNow;
}
