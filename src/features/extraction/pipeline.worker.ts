// Runs the heavy ML steps off the main thread so the page stays responsive.
import { extractNotes } from "../scoring/referenceNotes";
import { separateVocals, type DevicePreference } from "./separateVocals";
import type { StereoAudio } from "./types";

export type WorkerRequest =
	| { id: number; type: "separate"; audio: StereoAudio; device?: DevicePreference }
	| { id: number; type: "notes"; samples: Float32Array; sampleRate: number };

export type WorkerPhase = "download" | "run";

export type WorkerResponse =
	| { id: number; type: "progress"; phase: WorkerPhase; progress: number; detail?: string }
	| { id: number; type: "done"; result: unknown }
	| { id: number; type: "error"; message: string };

const post = (message: WorkerResponse, transfer: Transferable[] = []) =>
	self.postMessage(message, { transfer });

self.onmessage = async ({ data: request }: MessageEvent<WorkerRequest>) => {
	const { id } = request;
	const progress = (phase: WorkerPhase) => (value: number, detail?: string) =>
		post({ id, type: "progress", phase, progress: value, detail });

	try {
		if (request.type === "notes") {
			post({ id, type: "done", result: extractNotes(request.samples, request.sampleRate) });
			return;
		}
		const stems = await separateVocals(request.audio, {
			onDownload: progress("download"),
			onProgress: progress("run"),
			device: request.device,
		});
		post({ id, type: "done", result: stems }, [
			stems.vocals.left.buffer,
			stems.vocals.right.buffer,
			stems.backing.left.buffer,
			stems.backing.right.buffer,
		]);
	} catch (err) {
		post({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
	}
};
