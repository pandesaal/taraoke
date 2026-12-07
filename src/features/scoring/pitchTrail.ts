// How long readings are kept: a little longer than the note lane shows.
const TRAIL_MS = 2000;
// Smoothing time constant: higher is steadier but slower to follow the singer.
const SMOOTHING_MS = 50;
// While there's sound but no pitch is found, the last pitch is held for up to this long.
const MAX_GAP_MS = 600;
// A jump this many semitones is only believed once JUMP_CONFIRM_FRAMES readings agree.
const JUMP_SEMITONES = 2;
const JUMP_CONFIRM_FRAMES = 3;
const JUMP_AGREEMENT = 1;
// A jump of about an octave is often the detector slipping, so it needs ~200 ms of agreement.
const OCTAVE_CONFIRM_FRAMES = 12;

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

/** A trail of points smoothed elsewhere (by the singer's phone), kept as they are. */
export function createReceivedTrail(): PitchTrail {
	let points: SungPoint[] = [];
	let lastSung: SungPoint | null = null;
	return {
		add(timeMs, midi) {
			const point = { timeMs, midi };
			points.push(point);
			if (midi !== null) lastSung = point;
			const stale = points.findIndex((p) => p.timeMs >= timeMs - TRAIL_MS);
			if (stale > 0) points = points.slice(stale);
		},
		clear() {
			points = [];
			lastSung = null;
		},
		points: () => points,
		latestSung: () => lastSung,
	};
}

/** Whether `midi` is about a whole number of octaves away from `reference`. */
function isOctaveJump(midi: number, reference: number) {
	const octaves = Math.round((midi - reference) / 12);
	return octaves !== 0 && Math.abs(midi - reference - 12 * octaves) <= JUMP_AGREEMENT;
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
				// The detector often misses frames mid-note.
				if (singing && smoothed !== null && timeMs - lastPitchMs <= MAX_GAP_MS) {
					lastSung = { timeMs, midi: smoothed };
					push(lastSung);
				} else {
					push({ timeMs, midi: null });
				}
				return;
			}

			if (smoothed === null) {
				smoothed = midi;
			} else {
				if (Math.abs(midi - smoothed) > JUMP_SEMITONES) {
					pending.push(midi);
					const frames = isOctaveJump(midi, smoothed) ? OCTAVE_CONFIRM_FRAMES : JUMP_CONFIRM_FRAMES;
					const agreeing = pending.slice(-frames);
					const center = median(agreeing);
					if (
						agreeing.length < frames ||
						agreeing.some((value) => Math.abs(value - center) > JUMP_AGREEMENT)
					) {
						return;
					}
					// A real jump to a new note: go there directly instead of gliding.
					smoothed = center;
				} else if (lastSung) {
					const alpha = 1 - Math.exp(-(timeMs - lastSung.timeMs) / SMOOTHING_MS);
					smoothed += alpha * (midi - smoothed);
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
