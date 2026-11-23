// Pitch points in a singer's live update.
import type { SingerUpdate } from "../../../shared/events";

/** The update's points, or its one sample when an older phone sent no batch. */
export function readUpdatePoints(update: Pick<SingerUpdate, "timeMs" | "midi" | "points">): [number, number | null][] {
	return update.points ?? [[update.timeMs, update.midi]];
}
