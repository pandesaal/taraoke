// Generates word-level timestamped lyrics from the vocal stem with quantized
// Whisper (whisper-tiny / whisper-base) via @huggingface/transformers, then
// formats them as LRC so the lyrics feature can play them back.
export async function transcribeLyrics(_vocals: AudioBuffer): Promise<string> {
  throw new Error('transcribeLyrics: not implemented')
}
