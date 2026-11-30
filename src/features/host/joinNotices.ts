// Who just joined, for the host's "{name} joined!" notices.
import type { Player } from "../../../shared/events";

/** Singers whose id isn't in `knownIds`. */
export function newSingers(knownIds: ReadonlySet<string>, players: Player[]): Player[] {
	return players.filter((p) => p.role === "singer" && !knownIds.has(p.id));
}
