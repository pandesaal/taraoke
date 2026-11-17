// Stretches of a song skipped by scrubbing, as [fromMs, toMs] ranges. Notes in them aren't scored.
export type Skips = [number, number][];

/** Adds a jump forward from `fromMs` to `toMs`. */
export function addSkip(skips: Skips, fromMs: number, toMs: number): Skips {
	if (toMs <= fromMs) return skips;
	const merged: Skips = [];
	let [start, end] = [fromMs, toMs];
	for (const [a, b] of skips) {
		if (b < start || a > end) merged.push([a, b]);
		else [start, end] = [Math.min(a, start), Math.max(b, end)];
	}
	merged.push([start, end]);
	return merged.sort((x, y) => x[0] - y[0]);
}

/** Takes out `fromMs` to `toMs`, which has now been played. Returns the same array if nothing changed. */
export function markPlayed(skips: Skips, fromMs: number, toMs: number): Skips {
	if (!skips.some(([a, b]) => a < toMs && b > fromMs)) return skips;
	return skips.flatMap(([a, b]): Skips => {
		if (b <= fromMs || a >= toMs) return [[a, b]];
		const left: Skips = a < fromMs ? [[a, fromMs]] : [];
		const right: Skips = b > toMs ? [[toMs, b]] : [];
		return [...left, ...right];
	});
}

/** Whether a note from `startMs` to `endMs` was mostly skipped. */
export function isSkipped(skips: Skips, startMs: number, endMs: number) {
	const middle = (startMs + endMs) / 2;
	return skips.some(([a, b]) => middle >= a && middle < b);
}
