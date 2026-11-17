// The host's camera (with its mic, so clips have the room's singing) and clip recording.
import { useEffect, useState } from "react";

/** The camera stream while `enabled`, or why it couldn't start. */
export function useCamera(enabled: boolean) {
	const [state, setState] = useState<{ stream: MediaStream | null; error: string | null }>({ stream: null, error: null });

	useEffect(() => {
		if (!enabled) return;
		let stream: MediaStream | null = null;
		let cancelled = false;
		navigator.mediaDevices
			?.getUserMedia({ video: { width: 1280, height: 720 }, audio: true })
			.then(
				(started) => {
					if (cancelled) started.getTracks().forEach((t) => t.stop());
					else setState({ stream: (stream = started), error: null });
				},
				(err) => !cancelled && setState({ stream: null, error: err instanceof Error ? err.message : String(err) }),
			);
		return () => {
			cancelled = true;
			stream?.getTracks().forEach((t) => t.stop());
		};
	}, [enabled]);

	return enabled ? state : { stream: null, error: null };
}

const TYPES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];

export interface Recording {
	pause(): void;
	resume(): void;
	/** Stops and gives the clip. */
	stop(): Promise<Blob>;
}

export function startRecording(stream: MediaStream): Recording {
	const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
	const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
	const chunks: Blob[] = [];
	recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
	recorder.start(1000);
	return {
		pause: () => recorder.state === "recording" && recorder.pause(),
		resume: () => recorder.state === "paused" && recorder.resume(),
		stop: () =>
			new Promise((resolve) => {
				if (recorder.state === "inactive") return resolve(new Blob(chunks, { type: recorder.mimeType }));
				recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
				recorder.stop();
			}),
	};
}
