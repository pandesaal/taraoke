// In-browser FFmpeg: extracts a video's audio and encodes the backing track to MP3.
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import type { ProgressCallback, StereoAudio } from "./types";
import { COPY_VIDEO_ARGS, videoEncodeArgs } from "../../../shared/videoArgs";

// The FFmpeg core (~30 MB of WASM) is loaded from a CDN on first use.
const CORE_URL = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
// The separation model expects 44.1 kHz stereo.
const SAMPLE_RATE = 44100;

let ffmpegPromise: Promise<FFmpeg> | null = null;

function getFFmpeg() {
	ffmpegPromise ??= (async () => {
		const ffmpeg = new FFmpeg();
		await ffmpeg.load({
			coreURL: await toBlobURL(`${CORE_URL}/ffmpeg-core.js`, "text/javascript"),
			wasmURL: await toBlobURL(`${CORE_URL}/ffmpeg-core.wasm`, "application/wasm"),
		});
		return ffmpeg;
	})().catch((err) => {
		ffmpegPromise = null;
		throw err;
	});
	return ffmpegPromise;
}

/** Drops the FFmpeg instance, e.g. after a failed decode left it unusable; the next use loads a fresh one. */
function resetFFmpeg() {
	const old = ffmpegPromise;
	ffmpegPromise = null;
	void old?.then((ffmpeg) => ffmpeg.terminate()).catch(() => {});
}

async function run(args: string[], onProgress?: ProgressCallback) {
	const ffmpeg = await getFFmpeg();
	const handler = ({ progress }: { progress: number }) =>
		onProgress?.(Math.min(Math.max(progress, 0), 1));
	ffmpeg.on("progress", handler);
	try {
		const code = await ffmpeg.exec(args);
		if (code !== 0) throw new Error(`FFmpeg exited with code ${code}`);
	} finally {
		ffmpeg.off("progress", handler);
	}
}

/** Decodes the audio track of a video (or audio) file to 44.1 kHz stereo. */
export async function extractAudio(file: File, onProgress?: ProgressCallback): Promise<StereoAudio> {
	const ffmpeg = await getFFmpeg();
	await ffmpeg.writeFile("input", await fetchFile(file));
	try {
		// Raw 32-bit float samples, so no WAV parsing is needed.
		await run(
			["-i", "input", "-vn", "-ac", "2", "-ar", String(SAMPLE_RATE), "-f", "f32le", "audio.raw"],
			onProgress,
		);
		const data = (await ffmpeg.readFile("audio.raw")) as Uint8Array;
		const interleaved = new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
		const length = interleaved.length / 2;
		const left = new Float32Array(length);
		const right = new Float32Array(length);
		for (let i = 0; i < length; i++) {
			left[i] = interleaved[2 * i];
			right[i] = interleaved[2 * i + 1];
		}
		return { left, right, sampleRate: SAMPLE_RATE };
	} finally {
		await ffmpeg.deleteFile("input").catch(() => {});
		await ffmpeg.deleteFile("audio.raw").catch(() => {});
	}
}

/** The video's codec name (e.g. "h264"), read from FFmpeg's log, or null if it can't tell. */
async function probeVideoCodec(ffmpeg: FFmpeg, input: string): Promise<string | null> {
	let codec: string | null = null;
	const onLog = ({ message }: { message: string }) => {
		codec ??= /Video: (\w+)/.exec(message)?.[1] ?? null;
	};
	ffmpeg.on("log", onLog);
	try {
		// No output file, so this "fails"; the log still describes the input.
		await ffmpeg.exec(["-hide_banner", "-i", input]);
	} finally {
		ffmpeg.off("log", onLog);
	}
	return codec;
}

/** Muted MP4 of the video, with arguments picked from its codec. */
async function muteWith(file: File, args: (codec: string | null) => string[], onProgress?: ProgressCallback) {
	const ffmpeg = await getFFmpeg();
	const output = "muted.mp4";
	await ffmpeg.writeFile("source", await fetchFile(file));
	try {
		const codec = await probeVideoCodec(ffmpeg, "source");
		await run(["-i", "source", ...args(codec), output], onProgress);
		const data = (await ffmpeg.readFile(output)) as Uint8Array;
		return new Blob([data.slice()], { type: "video/mp4" });
	} finally {
		await ffmpeg.deleteFile("source").catch(() => {});
		await ffmpeg.deleteFile(output).catch(() => {});
	}
}

/** The video without its sound (the stage plays it muted), as H.264 MP4: copied if it already is, else re-encoded. */
export async function muteVideo(file: File, onProgress?: ProgressCallback): Promise<Blob> {
	try {
		return await muteWith(file, videoEncodeArgs, onProgress);
	} catch (err) {
		// This FFmpeg can't decode some codecs (AV1); `npm run transcode-videos` converts those later.
		console.warn("Couldn't convert the video to H.264, so it's kept as is:", err);
		resetFFmpeg();
		return muteWith(file, () => COPY_VIDEO_ARGS, onProgress);
	}
}

/** Encodes stereo audio to an MP3 file. */
export async function encodeMp3(audio: StereoAudio, onProgress?: ProgressCallback): Promise<Blob> {
	const ffmpeg = await getFFmpeg();
	const interleaved = new Float32Array(audio.left.length * 2);
	for (let i = 0; i < audio.left.length; i++) {
		interleaved[2 * i] = audio.left[i];
		interleaved[2 * i + 1] = audio.right[i];
	}
	await ffmpeg.writeFile("bgm.raw", new Uint8Array(interleaved.buffer));
	try {
		await run(
			[
				"-f", "f32le", "-ar", String(audio.sampleRate), "-ac", "2", "-i", "bgm.raw",
				"-codec:a", "libmp3lame", "-b:a", "192k", "bgm.mp3",
			],
			onProgress,
		);
		const data = (await ffmpeg.readFile("bgm.mp3")) as Uint8Array;
		return new Blob([data.slice()], { type: "audio/mpeg" });
	} finally {
		await ffmpeg.deleteFile("bgm.raw").catch(() => {});
		await ffmpeg.deleteFile("bgm.mp3").catch(() => {});
	}
}
