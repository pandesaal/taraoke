export interface PitchReading {
  frequency: number
  note: string
  octave: number
  cents: number
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function frequencyToNote(frequency: number): PitchReading {
  const midi = 69 + 12 * Math.log2(frequency / 440)
  const rounded = Math.round(midi)
  return {
    frequency,
    note: NOTE_NAMES[((rounded % 12) + 12) % 12],
    octave: Math.floor(rounded / 12) - 1,
    cents: Math.round((midi - rounded) * 100),
  }
}
