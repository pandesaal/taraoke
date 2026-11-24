// The host's live scoreboard rows.

// A singer with no update for this long shows as quiet.
const ACTIVE_MS = 5000;

/** The top singers by score, each marked active if they sent an update lately. */
export function scoreboardRows<T extends { score: number; receivedAt: number }>(
	singers: T[],
	now: number,
	limit = 5,
): (T & { active: boolean })[] {
	return [...singers]
		.sort((a, b) => b.score - a.score)
		.slice(0, limit)
		.map((s) => ({ ...s, active: now - s.receivedAt < ACTIVE_MS }));
}
