// How long readings are kept: a little longer than the note lane shows.
const TRAIL_MS = 2000;
// Smoothing time constant: higher is steadier but slower to follow the singer.
const SMOOTHING_MS = 50;
// While there's sound but no pitch is found, the last pitch is held for up to this
// long. After that the singer has stopped, and the next reading starts fresh.
const MAX_GAP_MS = 600;
// A reading this many semitones away from the current pitch is only believed once
// JUMP_CONFIRM_FRAMES readings in a row agree on it. One-off stray readings are dropped.
const JUMP_SEMITONES = 2;
const JUMP_CONFIRM_FRAMES = 3;
const JUMP_AGREEMENT = 1;

export interface SungPoint {
	timeMs: number;
	/** Smoothed fractional MIDI number, or null when not singing. */
	midi: number | null;
}

/** The singer's recent pitch, oldest first, for drawing their pitch line. */
export interface PitchTrail {
	/** `midi` is null when no pitch was found; `singing` says whether there was still sound. */
	add(timeMs: number, midi: number | null, singing: boolean): void;
	clear(): void;
	points(): readonly SungPoint[];
	/** Latest point with a pitch, if any. */
	latestSung(): SungPoint | null;
}

/** Moves `midi` to the octave nearest `reference`, so octave slips don't make the line jump. */
function nearestOctave(midi: number, reference: number) {
	return midi + 12 * Math.round((reference - midi) / 12);
}

function median(values: number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[sorted.length >> 1];
}

export function createPitchTrail(): PitchTrail {
	let points: SungPoint[] = [];
	let smoothed: number | null = null;
	let lastSung: SungPoint | null = null;
	// When the detector last actually found a pitch (lastSung also advances while holding).
	let lastPitchMs = -Infinity;
	// Readings far from the current pitch, waiting to be confirmed as a real jump.
	let pending: number[] = [];

	const push = (point: SungPoint) => {
		points.push(point);
		const stale = points.findIndex((p) => p.timeMs >= point.timeMs - TRAIL_MS);
		if (stale > 0) points = points.slice(stale);
	};

	return {
		add(timeMs, midi, singing) {
			if (timeMs - lastPitchMs > MAX_GAP_MS) {
				smoothed = null;
				pending = [];
			}

			if (midi === null) {
				// The detector often misses frames mid-note. While there's still sound, hold
				// the last pitch rather than breaking the line.
				if (singing && smoothed !== null && timeMs - lastPitchMs <= MAX_GAP_MS) {
					lastSung = { timeMs, midi: smoothed };
					push(lastSung);
				} else {
					push({ timeMs, midi: null });
				}
				return;
			}

			if (smoothed === null) {
				// Keep the octave of the last phrase, if there was one.
				smoothed = lastSung?.midi != null ? nearestOctave(midi, lastSung.midi) : midi;
			} else {
				const folded = nearestOctave(midi, smoothed);
				if (Math.abs(folded - smoothed) > JUMP_SEMITONES) {
					pending.push(folded);
					const agreeing = pending.slice(-JUMP_CONFIRM_FRAMES);
					const center = median(agreeing);
					if (
						agreeing.length < JUMP_CONFIRM_FRAMES ||
						agreeing.some((value) => Math.abs(value - center) > JUMP_AGREEMENT)
					) {
						return;
					}
					// A real jump to a new note: go there directly instead of gliding.
					smoothed = center;
				} else if (lastSung) {
					const alpha = 1 - Math.exp(-(timeMs - lastSung.timeMs) / SMOOTHING_MS);
					smoothed += alpha * (folded - smoothed);
				}
				pending = [];
			}

			lastPitchMs = timeMs;
			lastSung = { timeMs, midi: smoothed };
			push(lastSung);
		},
		clear() {
			points = [];
			smoothed = null;
			lastSung = null;
			lastPitchMs = -Infinity;
			pending = [];
		},
		points: () => points,
		latestSung: () => lastSung,
	};
}
