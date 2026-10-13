// Splits a song into a vocal stem and a backing track (BGM) with a quantized
// vocal-isolation model (MDX-Net / Demucs) run locally via onnxruntime-web.
export interface Stems {
  vocals: AudioBuffer
  backing: AudioBuffer
}

export async function separateVocals(_audio: AudioBuffer): Promise<Stems> {
  throw new Error('separateVocals: not implemented')
}
