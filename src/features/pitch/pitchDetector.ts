import { YIN } from "pitchfinder";
import { frequencyToNote, type PitchReading } from "./notes";

// YIN runs on audio downsampled to ~24 kHz. Voices carry no useful pitch
// information above that, and it keeps the cost low enough for every frame.
const TARGET_SAMPLE_RATE = 24000;
// pitchfinder's YIN rounds its input down to the previous power of two and then
// only searches periods up to half of that. One sample over 1024 keeps the full
// 1024 window (~43 ms), so the longest detectable period is ~512 samples (~47 Hz
// at 24 kHz): below any singer's range, while keeping the reading close to live.
// Passing exactly 1024 would halve it to ~94 Hz.
const YIN_INPUT_LENGTH = 1025;
// Below this RMS level the input is treated as silence.
export const SILENCE_THRESHOLD = 0.01;
// Bass singers rarely go below ~E2 (82 Hz) in pop songs; highest sopranos ~C6 (1047 Hz).
const MIN_FREQ = 50;
const MAX_FREQ = 1600;

/** Called every animation frame. `reading` is null during silence or when no pitch is found. */
export type PitchListener = (reading: PitchReading | null, volume: number) => void;

export interface PitchDetector {
	stop(): void;
	/**
	 * How long after it is sung a sound shows up in a reading: the mic's input
	 * latency plus half the analysis window. Estimated from what the browser reports.
	 */
	readonly inputLatencyMs: number;
	/** How long after the browser plays audio it comes out of the speakers, as reported. */
	readonly outputLatencyMs: number;
}

// Used when the browser doesn't report a latency.
const DEFAULT_INPUT_LATENCY_S = 0.02;
const DEFAULT_OUTPUT_LATENCY_S = 0.05;

function rms(buffer: Float32Array) {
	let sum = 0;
	for (const sample of buffer) sum += sample * sample;
	return Math.sqrt(sum / buffer.length);
}

// Averaging each group of samples doubles as a crude low-pass filter, which
// prevents high harmonics from aliasing into the downsampled signal.
function downsample(input: Float32Array, factor: number, output: Float32Array) {
	for (let i = 0; i < output.length; i++) {
		let sum = 0;
		for (let j = 0; j < factor; j++) sum += input[i * factor + j];
		output[i] = sum / factor;
	}
}

/**
 * Asks for mic permission and starts reporting the singer's pitch to `onReading`.
 * Rejects with a DOMException (e.g. NotAllowedError) if the mic is unavailable.
 */
export async function startPitchDetector(onReading: PitchListener): Promise<PitchDetector> {
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: {
			// Browser voice processing distorts pitch, so turn it off.
			echoCancellation: false,
			noiseSuppression: false,
			autoGainControl: false,
		},
	});
	const context = new AudioContext();
	const factor = Math.max(1, Math.round(context.sampleRate / TARGET_SAMPLE_RATE));
	const rawLength = YIN_INPUT_LENGTH * factor;

	const analyser = context.createAnalyser();
	analyser.fftSize = 2 ** Math.ceil(Math.log2(rawLength));
	context.createMediaStreamSource(stream).connect(analyser);

	const detect = YIN({ sampleRate: context.sampleRate / factor });
	const buffer = new Float32Array(analyser.fftSize);
	// The analyser buffer is ordered oldest to newest; only analyse the newest
	// samples so the reading isn't lagging behind the singer.
	const recent = buffer.subarray(buffer.length - rawLength);
	const downsampled = new Float32Array(YIN_INPUT_LENGTH);

	let frame = 0;
	const tick = () => {
		analyser.getFloatTimeDomainData(buffer);
		const volume = rms(recent);
		let reading: PitchReading | null = null;

		if (volume > SILENCE_THRESHOLD) {
			downsample(recent, factor, downsampled);
			const frequency = detect(downsampled);
			if (frequency && frequency >= MIN_FREQ && frequency <= MAX_FREQ) {
				reading = frequencyToNote(frequency);
			}
		}
		onReading(reading, volume);
		frame = requestAnimationFrame(tick);
	};
	tick();

	const trackLatency = (stream.getAudioTracks()[0]?.getSettings() as { latency?: number } | undefined)?.latency;
	const inputLatencyS = (trackLatency || DEFAULT_INPUT_LATENCY_S) + rawLength / context.sampleRate / 2;
	const outputLatencyS = (context.outputLatency || DEFAULT_OUTPUT_LATENCY_S) + context.baseLatency;

	return {
		inputLatencyMs: inputLatencyS * 1000,
		outputLatencyMs: outputLatencyS * 1000,
		stop() {
			cancelAnimationFrame(frame);
			stream.getTracks().forEach((track) => track.stop());
			void context.close();
		},
	};
}
