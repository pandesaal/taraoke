// Compares the singer's live pitch (features/pitch) with the pitch of the
// original vocal stem, frame by frame. Scores are submitted to the server and
// shown at the end of the song.
export interface PitchFrame {
  timeMs: number
  frequency: number | null
}

export function scorePerformance(_singer: PitchFrame[], _reference: PitchFrame[]): number {
  throw new Error('scorePerformance: not implemented')
}
