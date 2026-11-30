// The range check's ear: a note counts once it's been held steady for a moment.
import { frequencyToNote, midiToFrequency } from "../pitch/notes";

/** "C3" for a MIDI note. */
export function noteName(midi: number) {
	const { note, octave } = frequencyToNote(midiToFrequency(midi));
	return `${note}${octave}`;
}

/** The held note (rounded MIDI) if the last `minCount` readings all sit within ±`spread` of their median, else null. */
export function stableNote(readings: number[], minCount = 15, spread = 1): number | null {
	if (readings.length < minCount) return null;
	const recent = readings.slice(-minCount);
	const sorted = [...recent].sort((a, b) => a - b);
	const median = sorted[Math.floor(sorted.length / 2)];
	return recent.every((midi) => Math.abs(midi - median) <= spread) ? Math.round(median) : null;
}
