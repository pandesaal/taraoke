import { frequencyToNote, type PitchReading } from "./notes";
import { createYin } from "./yin";

// YIN runs on audio downsampled to ~24 kHz. Voices carry no useful pitch
// information above that, and it keeps the cost low enough for every frame.
const TARGET_SAMPLE_RATE = 24000;
// ~43 ms windows: two periods of the lowest note (MIN_FREQ), while keeping the
// reading close to live.
const WINDOW_LENGTH = 1024;
// Below this RMS level the input is treated as silence.
export const SILENCE_THRESHOLD = 0.01;
// Bass singers rarely go below ~E2 (82 Hz) in pop songs; highest sopranos ~C6 (1047 Hz).
const MIN_FREQ = 60;
const MAX_FREQ = 1200;
// The mic is band-limited to the singing range before detection: rumble below
// and hiss above (a maxed-out mic gain with no auto gain is noisy) only confuse it.
const HIGH_PASS_HZ = 70;
const LOW_PASS_HZ = 1000;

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
	// Created after the permission prompt, by which time the click that started it
	// may no longer count as a user gesture. A suspended context hears only silence.
	if (context.state === "suspended") await context.resume();
	const factor = Math.max(1, Math.round(context.sampleRate / TARGET_SAMPLE_RATE));
	const rawLength = WINDOW_LENGTH * factor;

	const highPass = new BiquadFilterNode(context, { type: "highpass", frequency: HIGH_PASS_HZ });
	const lowPass = new BiquadFilterNode(context, { type: "lowpass", frequency: LOW_PASS_HZ });
	const analyser = context.createAnalyser();
	analyser.fftSize = 2 ** Math.ceil(Math.log2(rawLength));
	context.createMediaStreamSource(stream).connect(highPass).connect(lowPass).connect(analyser);

	const detect = createYin(WINDOW_LENGTH, { sampleRate: context.sampleRate / factor, minFreq: MIN_FREQ, maxFreq: MAX_FREQ });
	const buffer = new Float32Array(analyser.fftSize);
	// The analyser buffer is ordered oldest to newest; only analyse the newest
	// samples so the reading isn't lagging behind the singer.
	const recent = buffer.subarray(buffer.length - rawLength);
	const downsampled = new Float32Array(WINDOW_LENGTH);

	let frame = 0;
	const tick = () => {
		analyser.getFloatTimeDomainData(buffer);
		const volume = rms(recent);
		let reading: PitchReading | null = null;

		if (volume > SILENCE_THRESHOLD) {
			downsample(recent, factor, downsampled);
			const frequency = detect(downsampled);
			if (frequency) reading = frequencyToNote(frequency);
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
