// Strips the video track from an uploaded file and returns raw audio
// (input.mp4 → audio.wav) using in-browser FFmpeg (@ffmpeg/ffmpeg, @ffmpeg/util).
//
// Note: multithreaded ffmpeg.wasm needs cross-origin isolation (COOP/COEP
// headers) configured in vite.config.ts.
export async function extractAudio(_file: File): Promise<Blob> {
  throw new Error('extractAudio: not implemented')
}
