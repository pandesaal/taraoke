// Speaker delay from a tap-along: how far behind the beats the room hears them.

import { HOST_OUTPUT_LIMIT_MS } from "../../../shared/events";

export { HOST_OUTPUT_LIMIT_MS };
// Taps further than this from any beat are mis-taps.
const MAX_TAP_GAP_MS = 300;
// Fewer good taps than this aren't enough to trust.
const MIN_TAPS = 4;

/** The median tap-minus-beat gap (0 to HOST_OUTPUT_LIMIT_MS), or null with too few good taps. */
export function tapOffsetMs(beatsMs: number[], tapsMs: number[]): number | null {
	if (beatsMs.length === 0) return null;
	const gaps = tapsMs
		.map((tap) => {
			const nearest = beatsMs.reduce((best, beat) => (Math.abs(tap - beat) < Math.abs(tap - best) ? beat : best));
			return tap - nearest;
		})
		.filter((gap) => Math.abs(gap) <= MAX_TAP_GAP_MS)
		.sort((a, b) => a - b);
	if (gaps.length < MIN_TAPS) return null;
	const mid = gaps.length / 2;
	const median = gaps.length % 2 ? gaps[Math.floor(mid)] : (gaps[mid - 1] + gaps[mid]) / 2;
	return Math.min(HOST_OUTPUT_LIMIT_MS, Math.max(0, Math.round(median)));
}

const OUTPUT_KEY = "taraoke.hostOutputMs";
const SKIPPED_KEY = "taraoke.hostCalibrationSkipped";

/** This device's saved speaker delay, or null before it's calibrated. */
export function savedHostOutputMs(): number | null {
	try {
		const value = Number(localStorage.getItem(OUTPUT_KEY));
		return localStorage.getItem(OUTPUT_KEY) !== null && Number.isFinite(value) ? value : null;
	} catch {
		return null;
	}
}

export function saveHostOutputMs(ms: number) {
	try {
		localStorage.setItem(OUTPUT_KEY, String(ms));
	} catch {
		// Storage blocked: it lasts until the page closes.
	}
}

/** Whether to offer the calibration when a party starts: never done, never skipped. */
export function calibrationDue(): boolean {
	try {
		return savedHostOutputMs() === null && localStorage.getItem(SKIPPED_KEY) !== "1";
	} catch {
		return false;
	}
}

export function skipCalibration() {
	try {
		localStorage.setItem(SKIPPED_KEY, "1");
	} catch {
		// Storage blocked: it's offered again next time.
	}
}
