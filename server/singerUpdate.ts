// A phone's live update, checked before it's relayed to the host.
import type { SingerUpdate } from "../shared/events.ts";

// About as many points as a phone keeps for one update.
const MAX_POINTS = 300;
const MAX_OCTAVES = 4;

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const pitch = (value: unknown) => (isNumber(value) ? value : null);

function cleanPoints(value: unknown): [number, number | null][] | undefined {
	if (!Array.isArray(value)) return undefined;
	const points = value.filter(
		(p): p is [number, number | null] => Array.isArray(p) && isNumber(p[0]) && (p[1] === null || isNumber(p[1])),
	);
	return points.slice(-MAX_POINTS).map(([timeMs, midi]) => [timeMs, midi]);
}

function cleanShift(value: unknown): number | undefined {
	return isNumber(value) && value % 12 === 0 && Math.abs(value) <= 12 * MAX_OCTAVES ? value : undefined;
}

/** The update as the host may trust it, or null if it isn't one. */
export function cleanSingerUpdate(raw: unknown, playerId: string): SingerUpdate | null {
	if (!raw || typeof raw !== "object") return null;
	const update = raw as Record<string, unknown>;
	if (typeof update.queueItemId !== "string" || !isNumber(update.timeMs)) return null;
	const cleaned: SingerUpdate = {
		playerId,
		queueItemId: update.queueItemId,
		timeMs: update.timeMs,
		midi: pitch(update.midi),
		score: isNumber(update.score) ? Math.min(100, Math.max(0, update.score)) : 0,
		sang: update.sang === true,
		micOn: update.micOn === true,
	};
	if (isNumber(update.level)) cleaned.level = update.level;
	const points = cleanPoints(update.points);
	if (points) cleaned.points = points;
	const octaveShift = cleanShift(update.octaveShift);
	if (octaveShift !== undefined) cleaned.octaveShift = octaveShift;
	return cleaned;
}
