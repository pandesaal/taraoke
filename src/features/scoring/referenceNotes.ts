// Turns the isolated vocal stem into the notes the singer is scored against.
// Pitch is tracked with YIN every HOP_MS, then steady stretches of pitch are
// grouped into notes, like the note bars on a karaoke machine.
import { frequencyToMidi } from "../pitch/notes";

export interface Note {
	startMs: number;
	endMs: number;
	/** MIDI note number (A4 = 69). */
	midi: number;
}

/** Bump when extraction changes, so saved songs get their notes extracted again. */
export const NOTES_VERSION = 2;

const TARGET_SAMPLE_RATE = 11025;
const HOP_MS = 20;
// ~46 ms windows, long enough for two periods of the lowest note (MIN_FREQ).
const WINDOW_LENGTH = 512;
// YIN takes the first period whose dip is below YIN_THRESHOLD; for breathy frames
// with no such dip it falls back to the deepest dip, if it's below YIN_FALLBACK.
const YIN_THRESHOLD = 0.15;
const YIN_FALLBACK = 0.35;
// Singing is anything louder than this fraction of the song's loud parts, so soft
// passages count while the faint music bleed Demucs leaves behind doesn't.
const RELATIVE_SILENCE = 0.08;
const MIN_SILENCE = 0.002;
const MIN_FREQ = 65;
const MAX_FREQ = 1100;
// A new note starts once the pitch stays this far from the current note for
// NOTE_CHANGE_FRAMES frames. Vibrato and scoops swing less, or more briefly.
const NOTE_CHANGE_SEMITONES = 0.9;
const NOTE_CHANGE_FRAMES = 3;
// Consonants and breaths inside a note don't end it.
const MAX_GAP_MS = 120;
const MIN_NOTE_MS = 80;
// Notes this close together are joined end to start, so the bars of a phrase
// read as continuous (as on a karaoke machine) instead of broken up by consonants.
const BRIDGE_GAP_MS = 160;

function downsample(input: Float32Array, factor: number): Float32Array {
	const output = new Float32Array(Math.floor(input.length / factor));
	for (let i = 0; i < output.length; i++) {
		let sum = 0;
		for (let j = 0; j < factor; j++) sum += input[i * factor + j];
		output[i] = sum / factor;
	}
	return output;
}

function rms(buffer: Float32Array) {
	let sum = 0;
	for (const sample of buffer) sum += sample * sample;
	return Math.sqrt(sum / buffer.length);
}

function median(values: number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[sorted.length >> 1];
}

/**
 * YIN pitch detection (de Cheveigné & Kawahara, 2002), searching only periods in
 * the vocal range. pitchfinder's YIN searches from a period of 2 samples, where
 * breath noise makes false dips that a lenient threshold picks up as a pitch.
 * Returns the frequency, or null when the frame isn't pitched.
 */
function yin(window: Float32Array, sampleRate: number, difference: Float32Array): number | null {
	const minTau = Math.floor(sampleRate / MAX_FREQ);
	const maxTau = Math.min(Math.ceil(sampleRate / MIN_FREQ), window.length >> 1);
	const length = window.length - maxTau;
	for (let tau = 1; tau <= maxTau; tau++) {
		let sum = 0;
		for (let i = 0; i < length; i++) {
			const delta = window[i] - window[i + tau];
			sum += delta * delta;
		}
		difference[tau] = sum;
	}
	// Cumulative mean normalized difference.
	let running = 0;
	for (let tau = 1; tau <= maxTau; tau++) {
		running += difference[tau];
		difference[tau] = running > 0 ? (difference[tau] * tau) / running : 1;
	}

	let best = -1;
	for (let tau = minTau; tau <= maxTau; tau++) {
		if (difference[tau] < YIN_THRESHOLD) {
			while (tau + 1 <= maxTau && difference[tau + 1] < difference[tau]) tau++;
			best = tau;
			break;
		}
	}
	if (best < 0) {
		for (let tau = minTau; tau <= maxTau; tau++) {
			if (best < 0 || difference[tau] < difference[best]) best = tau;
		}
		if (difference[best] >= YIN_FALLBACK) return null;
	}

	// Parabolic interpolation between neighbouring periods for sub-sample accuracy.
	let period = best;
	if (best > minTau && best < maxTau) {
		const [a, b, c] = [difference[best - 1], difference[best], difference[best + 1]];
		const denominator = a - 2 * b + c;
		if (denominator !== 0) period += (a - c) / (2 * denominator);
	}
	return sampleRate / period;
}

/** Pitch of the vocals every HOP_MS, as fractional MIDI numbers (null when not singing). */
function trackPitch(samples: Float32Array, sampleRate: number): (number | null)[] {
	const factor = Math.max(1, Math.round(sampleRate / TARGET_SAMPLE_RATE));
	const audio = downsample(samples, factor);
	const rate = sampleRate / factor;
	const hop = Math.round((rate * HOP_MS) / 1000);
	const difference = new Float32Array(WINDOW_LENGTH);

	const windows: Float32Array[] = [];
	for (let start = 0; start + WINDOW_LENGTH <= audio.length; start += hop) {
		windows.push(audio.subarray(start, start + WINDOW_LENGTH));
	}
	const levels = windows.map(rms);
	const loud = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.95)] ?? 0;
	const silence = Math.max(MIN_SILENCE, loud * RELATIVE_SILENCE);

	const frames = windows.map((window, i) => {
		if (levels[i] <= silence) return null;
		const frequency = yin(window, rate, difference);
		return frequency ? frequencyToMidi(frequency) : null;
	});

	// A 5-frame median removes single-frame octave jumps, a common YIN error.
	return frames.map((midi, i) => {
		if (midi === null) return null;
		const neighbours = frames.slice(Math.max(0, i - 2), i + 3).filter((m): m is number => m !== null);
		return median(neighbours);
	});
}

export function extractNotes(samples: Float32Array, sampleRate: number): Note[] {
	const frames = trackPitch(samples, sampleRate);
	const maxGapFrames = MAX_GAP_MS / HOP_MS;
	const notes: Note[] = [];
	// Frames of the note being built, as [frame index, midi].
	let current: [number, number][] = [];
	// Frames that moved away from the current note, which may be the start of the next one.
	let moved: [number, number][] = [];

	const finish = () => {
		if (current.length === 0) return;
		const startMs = current[0][0] * HOP_MS;
		const endMs = (current[current.length - 1][0] + 1) * HOP_MS;
		if (endMs - startMs >= MIN_NOTE_MS) {
			notes.push({ startMs, endMs, midi: Math.round(median(current.map(([, midi]) => midi))) });
		}
		current = [];
	};

	frames.forEach((midi, i) => {
		const last = moved[moved.length - 1] ?? current[current.length - 1];
		if (midi === null) {
			if (last && i - last[0] > maxGapFrames) {
				current.push(...moved);
				moved = [];
				finish();
			}
			return;
		}
		if (current.length === 0) {
			current.push([i, midi]);
			return;
		}
		const center = median(current.map(([, m]) => m));
		if (Math.abs(midi - center) <= NOTE_CHANGE_SEMITONES) {
			// Back on the note: the excursion was vibrato or a scoop, so keep it in this note.
			current.push(...moved, [i, midi]);
			moved = [];
			return;
		}
		moved.push([i, midi]);
		const movedCenter = median(moved.map(([, m]) => m));
		if (moved.length >= NOTE_CHANGE_FRAMES && moved.every(([, m]) => Math.abs(m - movedCenter) <= NOTE_CHANGE_SEMITONES)) {
			finish();
			current = moved;
			moved = [];
		} else if (moved.length >= NOTE_CHANGE_FRAMES) {
			// Wandering pitch (a slide): drop the oldest frame and keep waiting for it to settle.
			current.push(moved.shift()!);
		}
	});
	current.push(...moved);
	finish();

	// Join same-pitch notes split by a consonant, and close small gaps within a phrase.
	const joined: Note[] = [];
	for (const note of notes) {
		const previous = joined[joined.length - 1];
		if (previous && note.startMs - previous.endMs <= BRIDGE_GAP_MS) {
			if (previous.midi === note.midi) {
				previous.endMs = note.endMs;
				continue;
			}
			previous.endMs = note.startMs;
		}
		joined.push({ ...note });
	}
	return joined;
}
