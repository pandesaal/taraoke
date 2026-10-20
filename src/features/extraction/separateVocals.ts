// Splits a song into vocals and a backing track (BGM) with HT-Demucs, run
// locally via onnxruntime-web. Runs inside the pipeline worker.
//
// Runs on the GPU (WebGPU) when the browser has one, otherwise on every CPU core.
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
// On the CPU, use every core but one (onnxruntime's default is at most 4). Only
// takes effect when the page is cross-origin isolated; otherwise it's one thread.
ort.env.wasm.numThreads = Math.max(1, Math.min(16, (navigator.hardwareConcurrency || 4) - 1));

export interface Stems {
	vocals: StereoAudio;
	backing: StereoAudio;
}

/**
 * Where the model runs. "gpu" uses WebGPU (Chrome, Edge, Safari 26+), usually
 * several times faster; "cpu" uses WebAssembly on every core. "auto" picks the
 * GPU when there is one and falls back to the CPU if the GPU fails.
 */
export type Device = "gpu" | "cpu";
export type DevicePreference = Device | "auto";

const DEVICE_LABELS: Record<Device, string> = { gpu: "GPU", cpu: "CPU" };

const sessions = new Map<Device, Promise<ort.InferenceSession>>();
// Set once the GPU fails (unsupported operators, out of memory, bad output), so
// later songs go straight to the CPU.
let gpuFailed = false;

async function hasGpu() {
	const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
	try {
		return Boolean(await gpu?.requestAdapter());
	} catch {
		return false;
	}
}

function getSession(device: Device, onDownload?: ProgressCallback) {
	let session = sessions.get(device);
	if (!session) {
		// The model is cached in IndexedDB after the first download (modelCache.ts),
		// so falling back to the CPU doesn't download it again.
		session = fetchModel(MODEL_URL, onDownload)
			.then((model) =>
				ort.InferenceSession.create(new Uint8Array(model), {
					executionProviders: device === "gpu" ? ["webgpu"] : ["wasm"],
					// Any graph optimization runs out of WebAssembly memory (std::bad_alloc)
					// while loading this model, on the GPU too, so it must stay disabled.
					graphOptimizationLevel: "disabled",
				}),
			)
			.catch((err) => {
				sessions.delete(device);
				throw err;
			});
		sessions.set(device, session);
	}
	return session;
}

/** Stops using the GPU for the rest of this page's life and frees its session. */
function abandonGpu(reason: unknown) {
	console.warn("Vocal separation on the GPU failed, using the CPU instead:", reason);
	gpuFailed = true;
	void sessions.get("gpu")?.then((session) => session.release()).catch(() => {});
	sessions.delete("gpu");
}

/** fp16 weights can overflow on some GPUs; a broken run shows up as NaN or Infinity. */
function isValidOutput(data: Float32Array) {
	for (let i = 0; i < data.length; i += 997) if (!Number.isFinite(data[i])) return false;
	return true;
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
	{
		onDownload,
		onProgress,
		device: preference = "auto",
	}: { onDownload?: ProgressCallback; onProgress?: ProgressCallback; device?: DevicePreference } = {},
): Promise<Stems> {
	if (audio.sampleRate !== SAMPLE_RATE) {
		throw new Error(`Expected ${SAMPLE_RATE} Hz audio, got ${audio.sampleRate} Hz`);
	}
	let device: Device =
		preference === "cpu" || (preference === "auto" && (gpuFailed || !(await hasGpu()))) ? "cpu" : "gpu";
	let session: ort.InferenceSession;
	try {
		session = await getSession(device, onDownload);
	} catch (err) {
		if (device === "cpu") throw err;
		abandonGpu(err);
		device = "cpu";
		session = await getSession(device, onDownload);
	}

	/** Runs one segment, moving to the CPU (and retrying) if the GPU fails. */
	const separate = async (input: Float32Array): Promise<Float32Array> => {
		try {
			const result = await session.run({ mix: new ort.Tensor("float32", input, [1, 2, SEGMENT]) });
			const data = result.stems.data as Float32Array;
			result.stems.dispose();
			if (device === "gpu" && !isValidOutput(data)) throw new Error("GPU output contains NaN or Infinity");
			return data;
		} catch (err) {
			if (device === "cpu") throw err;
			abandonGpu(err);
			device = "cpu";
			session = await getSession(device);
			return separate(input);
		}
	};

	const total = audio.left.length;
	const chunkCount = Math.max(1, Math.ceil(total / STRIDE));
	const window = fadeWindow();
	const vocals = [new Float32Array(total), new Float32Array(total)];
	const backing = [new Float32Array(total), new Float32Array(total)];
	const weight = new Float32Array(total);
	const input = new Float32Array(2 * SEGMENT);

	onProgress?.(0, `Segment 0 / ${chunkCount} · ${DEVICE_LABELS[device]}`);
	for (let chunk = 0; chunk < chunkCount; chunk++) {
		const start = chunk * STRIDE;
		const end = Math.min(start + SEGMENT, total);
		const length = end - start;

		// The last segment is zero-padded to the model's fixed length.
		input.fill(0);
		input.set(audio.left.subarray(start, end), 0);
		input.set(audio.right.subarray(start, end), SEGMENT);

		// Shape (1, 4 stems, 2 channels, SEGMENT).
		const stems = await separate(input);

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

		onProgress?.((chunk + 1) / chunkCount, `Segment ${chunk + 1} / ${chunkCount} · ${DEVICE_LABELS[device]}`);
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
