import type { Note } from "../scoring/referenceNotes";
import type { DevicePreference, Stems } from "./separateVocals";
import type { WorkerPhase, WorkerRequest, WorkerResponse } from "./pipeline.worker";
import type { ProgressCallback, StereoAudio } from "./types";

type PhaseCallbacks = Partial<Record<WorkerPhase, ProgressCallback>>;

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<
	number,
	{ resolve: (value: unknown) => void; reject: (error: Error) => void; callbacks: PhaseCallbacks }
>();

function getWorker() {
	if (!worker) {
		worker = new Worker(new URL("./pipeline.worker.ts", import.meta.url), { type: "module" });
		worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
			const request = pending.get(data.id);
			if (!request) return;
			if (data.type === "progress") {
				request.callbacks[data.phase]?.(data.progress, data.detail);
				return;
			}
			pending.delete(data.id);
			if (data.type === "done") request.resolve(data.result);
			else request.reject(new Error(data.message));
		};
	}
	return worker;
}

function send<T>(request: WorkerRequest, transfer: Transferable[], callbacks: PhaseCallbacks) {
	return new Promise<T>((resolve, reject) => {
		pending.set(request.id, { resolve: resolve as (value: unknown) => void, reject, callbacks });
		getWorker().postMessage(request, transfer);
	});
}

/** Note: transfers the audio buffers to the worker, so `audio` is unusable afterwards. */
export function separateInWorker(audio: StereoAudio, callbacks: PhaseCallbacks, device: DevicePreference = "auto") {
	return send<Stems>(
		{ id: nextId++, type: "separate", audio, device },
		[audio.left.buffer, audio.right.buffer],
		callbacks,
	);
}

/** Finds the notes sung in a vocal track. Transfers `samples` to the worker. */
export function extractNotesInWorker(samples: Float32Array, sampleRate: number) {
	return send<Note[]>({ id: nextId++, type: "notes", samples, sampleRate }, [samples.buffer], {});
}
