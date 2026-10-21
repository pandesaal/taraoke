// Video → karaoke-ready song:
//   1. Extract the audio from the video (FFmpeg)
//   2. Separate vocals from the backing track (HT-Demucs), while looking up
//      the song's synced lyrics on LRCLIB
//   3. Lyrics: align the LRCLIB (studio track) timings to the video's vocals, or, when
//      the song isn't listed, transcribe the vocals on the server (whisper.cpp)
//   4. Find the notes sung in the vocals, for pitch scoring
//   5. Encode the backing track and vocals to MP3 (FFmpeg)
import type { Note } from "../scoring/referenceNotes";
import { encodeMp3, extractAudio } from "./extractAudio";
import { bestAlignedLyrics, findSyncedLyrics } from "./fetchLyrics";
import { WHISPER_SAMPLE_RATE, type StereoAudio } from "./types";
import { transcribeLyrics } from "./transcribeLyrics";
import { extractNotesInWorker, separateInWorker } from "./workerClient";

export const PIPELINE_STEPS = [
	{ id: "extract", label: "Extracting audio from video" },
	{ id: "lyricsLookup", label: "Looking up lyrics online (LRCLIB)" },
	{ id: "separationModel", label: "Loading vocal separation model (~166 MB, first time only)" },
	{ id: "separate", label: "Separating vocals from music" },
	{ id: "transcribe", label: "Transcribing lyrics on the server (only if lyrics weren't found)" },
	{ id: "notes", label: "Finding the notes to score against" },
	{ id: "encode", label: "Encoding backing track and vocals (MP3)" },
] as const;

export type StepId = (typeof PIPELINE_STEPS)[number]["id"];

export interface StepUpdate {
	step: StepId;
	status: "active" | "done" | "skipped";
	/** 0 to 1, or null when the step can't report progress. */
	progress: number | null;
	detail?: string;
}

export interface PipelineResult {
	/** Backing track without vocals. */
	bgm: Blob;
	/** Isolated vocals, kept as the reference for pitch scoring. */
	vocals: Blob;
	/** Notes sung in the vocals, which the singer is scored against. */
	notes: Note[];
	/** Lyrics in LRC format. Review before use, especially transcribed ones. */
	lrc: string;
	/** Where the lyrics came from: looked up on LRCLIB, or transcribed by Whisper on the server. */
	lyricsSource: "lrclib" | "whisper";
}

export interface SongInfo {
	title: string;
	artist: string;
}

/** Downmixes and resamples to 16 kHz mono for Whisper, which also keeps the upload small. */
async function toWhisperInput(audio: StereoAudio): Promise<Float32Array> {
	const length = Math.ceil((audio.left.length * WHISPER_SAMPLE_RATE) / audio.sampleRate);
	const context = new OfflineAudioContext(1, length, WHISPER_SAMPLE_RATE);
	const buffer = context.createBuffer(2, audio.left.length, audio.sampleRate);
	buffer.copyToChannel(audio.left as Float32Array<ArrayBuffer>, 0);
	buffer.copyToChannel(audio.right as Float32Array<ArrayBuffer>, 1);
	const source = context.createBufferSource();
	source.buffer = buffer;
	source.connect(context.destination);
	source.start();
	const rendered = await context.startRendering();
	return rendered.getChannelData(0);
}

function toMono(audio: StereoAudio): Float32Array {
	return audio.left.map((left, i) => (left + audio.right[i]) / 2);
}

export async function runPipeline(
	video: File,
	{ title, artist }: SongInfo,
	onUpdate: (update: StepUpdate) => void,
): Promise<PipelineResult> {
	const reporter =
		(step: StepId) =>
		(progress: number | null, detail?: string) =>
			onUpdate({ step, status: "active", progress, detail });
	const done = (step: StepId, detail?: string) => onUpdate({ step, status: "done", progress: 1, detail });
	const skip = (step: StepId) => onUpdate({ step, status: "skipped", progress: null });

	reporter("extract")(0);
	const mix = await extractAudio(video, reporter("extract"));
	done("extract");

	reporter("lyricsLookup")(null);
	const lookup = findSyncedLyrics(title, artist, mix.left.length / mix.sampleRate).then((found) => {
		const versions = found.length > 1 ? ` (${found.length} versions)` : "";
		done("lyricsLookup", found[0] ? `Found: ${found[0].artistName} – ${found[0].trackName}${versions}` : "Not found");
		return found;
	});

	reporter("separationModel")(0);
	let modelLoaded = false;
	const stems = await separateInWorker(mix, {
		download: reporter("separationModel"),
		run: (progress, detail) => {
			if (!modelLoaded) {
				modelLoaded = true;
				done("separationModel");
			}
			reporter("separate")(progress, detail);
		},
	});
	done("separate");

	const vocalsMono = toMono(stems.vocals);

	// Lyrics, notes and MP3 encoding run at the same time: lyrics and notes in the
	// ML worker or on the server, encoding in FFmpeg's worker.
	const lyrics = (async (): Promise<Pick<PipelineResult, "lrc" | "lyricsSource">> => {
		// The version of the lyrics whose timing fits the vocals best.
		const best = bestAlignedLyrics(await lookup, vocalsMono, stems.vocals.sampleRate);
		if (best) {
			skip("transcribe");
			return { lrc: best.lrc, lyricsSource: "lrclib" };
		}

		// Whisper can't report progress, only that it's working.
		reporter("transcribe")(null);
		const lrc = await transcribeLyrics(await toWhisperInput(stems.vocals), WHISPER_SAMPLE_RATE);
		done("transcribe");
		return { lrc, lyricsSource: "whisper" };
	})();

	const notes = (async () => {
		reporter("notes")(null);
		// A copy, since the worker takes ownership of it and the lyrics step still needs the original.
		const result = await extractNotesInWorker(vocalsMono.slice(), stems.vocals.sampleRate);
		done("notes", `${result.length} notes`);
		return result;
	})();

	const encode = (async () => {
		reporter("encode")(0);
		const bgm = await encodeMp3(stems.backing, (p) => reporter("encode")(p / 2, "Backing track"));
		const vocals = await encodeMp3(stems.vocals, (p) => reporter("encode")(0.5 + p / 2, "Vocals"));
		done("encode");
		return { bgm, vocals };
	})();

	const [{ lrc, lyricsSource }, { bgm, vocals }, notesResult] = await Promise.all([lyrics, encode, notes]);
	return { bgm, vocals, notes: notesResult, lrc, lyricsSource };
}
