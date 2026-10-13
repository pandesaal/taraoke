// Plays the backing track with tone: key changes via Tone.PitchShift and tempo
// changes via Tone.GrainPlayer.
export interface BgmPlayer {
  play(): void
  pause(): void
  seek(seconds: number): void
  setSemitones(semitones: number): void
  setTempo(rate: number): void
  readonly currentTime: number
}

export function createBgmPlayer(_backing: AudioBuffer): BgmPlayer {
  throw new Error('createBgmPlayer: not implemented')
}
