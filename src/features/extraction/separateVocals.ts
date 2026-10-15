// Splits a song into vocals and a backing track (BGM) with HT-Demucs, run
// locally via onnxruntime-web. Runs inside the pipeline worker.
//
// Model: https://huggingface.co/adowu/htdemucs-onnx (MIT, from facebookresearch/demucs).
// It takes raw 44.1 kHz stereo audio in 7.8 s segments and returns four stems:
// drums, bass, other and vocals. The backing track is the sum of the first three.
import * as ort from "onnxruntime-web";
import { fetchModel } from "./modelCache";
import type { ProgressCallback, StereoAudio } from "./types";

const MODEL_URL =
	"https://huggingface.co/adowu/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx";
const SAMPLE_RATE = 44100;
const SEGMENT = 343980;
// Segments overlap by a quarter and are cross-faded, as in the model's reference infer.py.
const OVERLAP = SEGMENT / 4;
const STRIDE = SEGMENT - OVERLAP;
const VOCALS_STEM = 3;
const STEM_COUNT = 4;

ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions.web}/dist/`;

export interface Stems {
	vocals: StereoAudio;
	backing: StereoAudio;
}

let sessionPromise: Promise<ort.InferenceSession> | null = null;

function getSession(onDownload?: ProgressCallback) {
	sessionPromise ??= fetchModel(MODEL_URL, onDownload)
		.then((model) =>
			ort.InferenceSession.create(new Uint8Array(model), {
				executionProviders: ["wasm"],
				// Any graph optimization runs out of WebAssembly memory (std::bad_alloc)
				// while loading this model, so it must stay disabled.
				graphOptimizationLevel: "disabled",
			}),
		)
		.catch((err) => {
			sessionPromise = null;
			throw err;
		});
	return sessionPromise;
}

function fadeWindow() {
	const window = new Float32Array(SEGMENT).fill(1);
	for (let i = 0; i < OVERLAP; i++) {
		const fade = i / (OVERLAP - 1);
		window[i] = fade;
		window[SEGMENT - 1 - i] = fade;
	}
	return window;
}

export async function separateVocals(
	audio: StereoAudio,
	{ onDownload, onProgress }: { onDownload?: ProgressCallback; onProgress?: ProgressCallback } = {},
): Promise<Stems> {
	if (audio.sampleRate !== SAMPLE_RATE) {
		throw new Error(`Expected ${SAMPLE_RATE} Hz audio, got ${audio.sampleRate} Hz`);
	}
	const session = await getSession(onDownload);

	const total = audio.left.length;
	const chunkCount = Math.max(1, Math.ceil(total / STRIDE));
	const window = fadeWindow();
	const vocals = [new Float32Array(total), new Float32Array(total)];
	const backing = [new Float32Array(total), new Float32Array(total)];
	const weight = new Float32Array(total);
	const input = new Float32Array(2 * SEGMENT);

	onProgress?.(0, `Segment 0 / ${chunkCount}`);
	for (let chunk = 0; chunk < chunkCount; chunk++) {
		const start = chunk * STRIDE;
		const end = Math.min(start + SEGMENT, total);
		const length = end - start;

		// The last segment is zero-padded to the model's fixed length.
		input.fill(0);
		input.set(audio.left.subarray(start, end), 0);
		input.set(audio.right.subarray(start, end), SEGMENT);

		const result = await session.run({ mix: new ort.Tensor("float32", input, [1, 2, SEGMENT]) });
		// Shape (1, 4 stems, 2 channels, SEGMENT).
		const stems = result.stems.data as Float32Array;
		result.stems.dispose();

		for (let channel = 0; channel < 2; channel++) {
			const stemOffset = (stem: number) => (stem * 2 + channel) * SEGMENT;
			const vocalOffset = stemOffset(VOCALS_STEM);
			for (let i = 0; i < length; i++) {
				const w = window[i];
				let other = 0;
				for (let stem = 0; stem < STEM_COUNT; stem++) {
					if (stem !== VOCALS_STEM) other += stems[stemOffset(stem) + i];
				}
				vocals[channel][start + i] += stems[vocalOffset + i] * w;
				backing[channel][start + i] += other * w;
			}
		}
		for (let i = 0; i < length; i++) weight[start + i] += window[i];

		onProgress?.((chunk + 1) / chunkCount, `Segment ${chunk + 1} / ${chunkCount}`);
	}

	for (let i = 0; i < total; i++) {
		const w = Math.max(weight[i], 1e-8);
		vocals[0][i] /= w;
		vocals[1][i] /= w;
		backing[0][i] /= w;
		backing[1][i] /= w;
	}

	return {
		vocals: { left: vocals[0], right: vocals[1], sampleRate: SAMPLE_RATE },
		backing: { left: backing[0], right: backing[1], sampleRate: SAMPLE_RATE },
	};
}
