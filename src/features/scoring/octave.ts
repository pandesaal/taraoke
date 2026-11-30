// Which octave a singer's pitch line is drawn in, so a voice an octave off still lands on the notes.
import type { Note } from "./referenceNotes";
import { firstNoteEndingAfter } from "./score";
import type { VoiceRange } from "../../../shared/voice";

// The line moves to another octave once the singer is more than this many semitones from the note.
export const OCTAVE_HYSTERESIS = 7;

export interface OctaveFollower {
	/** The shift (a multiple of 12) to draw `sung` with, given the note to aim for. Silence keeps the last one. */
	update(sung: number | null, target: number | null): number;
	reset(): void;
}

/** One shift per line, changed only when far from the note, so it doesn't flip. */
export function createOctaveFollower(): OctaveFollower {
	let shift = 0;
	return {
		update(sung, target) {
			if (sung !== null && target !== null && Math.abs(sung + shift - target) > OCTAVE_HYSTERESIS) {
				shift = 12 * Math.round((target - sung) / 12);
			}
			return shift;
		},
		reset() {
			shift = 0;
		},
	};
}

/** The note being sung at `timeMs`, or else the closest one in time within `windowMs`. */
export function nearestNoteMidi(notes: Note[], timeMs: number, windowMs = 4500): number | null {
	let best: number | null = null;
	let bestGap = Infinity;
	for (let i = firstNoteEndingAfter(notes, timeMs - windowMs); i < notes.length; i++) {
		const note = notes[i];
		if (note.startMs > timeMs + windowMs) break;
		const gap = Math.max(note.startMs - timeMs, timeMs - note.endMs, 0);
		if (gap < bestGap) {
			best = note.midi;
			bestGap = gap;
		}
	}
	return best;
}

/** The fixed shift that puts a song's notes in the middle of a singer's range. */
export function octaveShiftFor(range: VoiceRange, notes: { midi: number }[]): number {
	if (notes.length === 0) return 0;
	const sorted = notes.map((n) => n.midi).sort((a, b) => a - b);
	const mid = sorted.length / 2;
	const median = sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
	// `|| 0` turns -0 into 0.
	return 12 * Math.round((median - (range.lowMidi + range.highMidi) / 2) / 12) || 0;
}
