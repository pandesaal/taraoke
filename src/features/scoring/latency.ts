// Works out how late the singer's voice reaches the pitch detector, compared to
// the song clock. You sing along to what you hear, and the music comes out of the
// speakers late (Bluetooth headphones: 150–300 ms), then the mic adds its own
// delay. Browsers only roughly report this, so it is refined while the person
// sings: whichever delay best lines their pitch up with the song's notes.
import type { Note } from "./referenceNotes";
import { firstNoteEndingAfter, pitchDistance } from "./score";

const MIN_MS = 0;
const MAX_MS = 600;
const STEP_MS = 10;
// Readings from this far back are used to estimate.
const WINDOW_MS = 15000;
const ESTIMATE_EVERY_MS = 2000;
// Enough singing in the window to trust an estimate.
const MIN_READINGS = 90;
// Delays further from the device-reported one need a little more evidence.
const PRIOR_WEIGHT = 0.0004;
// The best delay must match this much of the singing, and this much more than average.
const MIN_FIT = 0.25;
const MIN_PEAK = 0.15;
// Each new estimate moves the current one this fraction of the way.
const ADAPT_RATE = 0.5;

export interface LatencyEstimator {
	/** Feed every pitch reading, timed by the song clock when it arrived. */
	add(timeMs: number, midi: number | null): void;
	/** Total delay from song clock to reading, in ms. */
	totalMs(): number;
	/** The device-reported delay, once the mic is running. Kept as the starting point until refined. */
	setReported(reportedMs: number): void;
}

export function createLatencyEstimator(notes: Note[], reportedMs: number): LatencyEstimator {
	let prior = reportedMs;
	let current = reportedMs;
	let readings: { timeMs: number; midi: number }[] = [];
	let lastEstimateMs = -Infinity;
	let refined = false;

	/** Fraction of readings matching the note that was playing `lag` ms before them. */
	const fit = (lag: number) => {
		let matched = 0;
		for (const { timeMs, midi } of readings) {
			const t = timeMs - lag;
			const i = firstNoteEndingAfter(notes, t);
			if (i < notes.length && notes[i].startMs <= t && pitchDistance(midi, notes[i].midi) <= 1) matched++;
		}
		return matched / readings.length;
	};

	const estimate = () => {
		let best = current;
		let bestScore = -Infinity;
		let bestFit = 0;
		let fitSum = 0;
		let count = 0;
		for (let lag = MIN_MS; lag <= MAX_MS; lag += STEP_MS) {
			const value = fit(lag);
			fitSum += value;
			count++;
			const score = value - (PRIOR_WEIGHT * Math.abs(lag - prior)) / STEP_MS;
			if (score > bestScore) {
				bestScore = score;
				best = lag;
				bestFit = value;
			}
		}
		// Only trust a clear peak. Singing off the melody, or holding one note,
		// fits about as well at any delay, which says nothing about the latency.
		if (bestFit < MIN_FIT || bestFit - fitSum / count < MIN_PEAK) return;
		current += (best - current) * ADAPT_RATE;
		refined = true;
	};

	return {
		add(timeMs, midi) {
			// A clock jump backwards (rewind, or catching up with the music) invalidates the window.
			if (readings.length > 0 && timeMs < readings[readings.length - 1].timeMs - 500) {
				readings = [];
				lastEstimateMs = -Infinity;
			}
			if (midi !== null) readings.push({ timeMs, midi });
			const stale = readings.findIndex((r) => r.timeMs >= timeMs - WINDOW_MS);
			if (stale > 0) readings = readings.slice(stale);
			if (notes.length > 0 && readings.length >= MIN_READINGS && timeMs - lastEstimateMs >= ESTIMATE_EVERY_MS) {
				lastEstimateMs = timeMs;
				estimate();
			}
		},
		totalMs: () => current,
		setReported(reportedMs) {
			prior = reportedMs;
			if (!refined) current = reportedMs;
		},
	};
}
