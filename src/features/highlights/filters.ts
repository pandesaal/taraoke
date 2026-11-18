// Highlight filters: previewed live with CSS, burned in on export (Premium).
import { startRecording } from "./camera";

export const FILTERS = [
	{ id: "original", label: "Original", css: "none" },
	{ id: "bw", label: "Black & white", css: "grayscale(1) contrast(1.1)" },
	{ id: "vintage", label: "Vintage", css: "sepia(0.6) contrast(1.1) saturate(0.8) brightness(0.95)" },
	{ id: "warm", label: "Warm", css: "sepia(0.25) saturate(1.3) hue-rotate(-10deg)" },
	{ id: "cool", label: "Cool", css: "saturate(1.1) hue-rotate(15deg) brightness(1.05)" },
	{ id: "vivid", label: "Vivid", css: "saturate(1.7) contrast(1.15)" },
] as const;

export type Filter = (typeof FILTERS)[number];

/**
 * Plays the clip through a canvas with the filter and records the result, in real time.
 * The sound is captured without coming out of the speakers.
 */
export async function exportFiltered(url: string, filter: Filter, expectedMs: number, onProgress: (done: number) => void) {
	const video = document.createElement("video");
	video.src = url;
	video.playsInline = true;
	await new Promise<void>((resolve, reject) => {
		video.onloadedmetadata = () => resolve();
		video.onerror = () => reject(new Error("Couldn't load the clip."));
	});

	const canvas = document.createElement("canvas");
	canvas.width = video.videoWidth || 1280;
	canvas.height = video.videoHeight || 720;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Couldn't prepare the export.");
	context.filter = filter.css;

	const audio = new AudioContext();
	const sound = audio.createMediaStreamDestination();
	audio.createMediaElementSource(video).connect(sound);
	const recording = startRecording(new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...sound.stream.getAudioTracks()]));

	let frame = 0;
	const draw = () => {
		context.drawImage(video, 0, 0, canvas.width, canvas.height);
		// Recorded clips often don't know their length, so progress uses the expected one.
		onProgress(Math.min(1, (video.currentTime * 1000) / expectedMs));
		frame = requestAnimationFrame(draw);
	};
	await video.play();
	draw();
	await new Promise<void>((resolve) => (video.onended = () => resolve()));
	cancelAnimationFrame(frame);
	const blob = await recording.stop();
	void audio.close();
	return blob;
}

/** Saves a file the way a download link would. */
export function saveBlob(blob: Blob, name: string) {
	const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
