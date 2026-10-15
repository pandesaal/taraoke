export interface StereoAudio {
	left: Float32Array;
	right: Float32Array;
	sampleRate: number;
}

/** Progress of the current step, from 0 to 1, with an optional detail message. */
export type ProgressCallback = (progress: number, detail?: string) => void;

// Whisper expects 16 kHz mono audio.
export const WHISPER_SAMPLE_RATE = 16000;
