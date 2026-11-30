// A singer's comfortable range, found by the range check, so each song can be drawn in their octave.

export interface VoiceRange {
	lowMidi: number;
	highMidi: number;
}

// C1 to C7: anything outside is a misheard note.
const LOWEST_MIDI = 24;
const HIGHEST_MIDI = 96;
// Narrower than this and the check most likely caught one note twice.
const MIN_SPAN = 5;

/** The range if `value` is a believable one, else null. */
export function parseVoiceRange(value: unknown): VoiceRange | null {
	if (typeof value !== "object" || value === null) return null;
	const { lowMidi, highMidi } = value as Record<string, unknown>;
	if (!Number.isInteger(lowMidi) || !Number.isInteger(highMidi)) return null;
	const low = lowMidi as number;
	const high = highMidi as number;
	if (low < LOWEST_MIDI || high > HIGHEST_MIDI || high - low < MIN_SPAN) return null;
	return { lowMidi: low, highMidi: high };
}
