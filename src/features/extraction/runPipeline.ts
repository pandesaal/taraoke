// Video → karaoke song: audio, vocal separation, lyrics, notes, then MP3s.
import { isAudioUpload, type LyricsSource } from "../../../shared/songs";
import type { Note } from "../scoring/referenceNotes";
import { encodeMp3, extractAudio, muteVideo } from "./extractAudio";
import { bestAlignedLyrics, findSyncedLyrics, isSameRecording } from "./fetchLyrics";
import { WHISPER_SAMPLE_RATE, type StereoAudio } from "./types";
import { matchLyrics, pastedLines, type LyricsChanges } from "./matchLyrics";
import { parseLrcLines } from "../../../shared/words";
import { guessLanguage } from "../../../shared/language";
import { transcribeLyrics } from "./transcribeLyrics";
import { extractNotesInWorker, separateInWorker } from "./workerClient";

export const PIPELINE_STEPS = [
	{ id: "extract", label: "Extracting audio from video" },
	{ id: "mute", label: "Removing the video's sound" },
	{ id: "lyricsLookup", label: "Looking up lyrics online (LRCLIB)" },
	{ id: "separationModel", label: "Loading vocal separation model (~166 MB, first time only)" },
	{ id: "separate", label: "Separating vocals from music" },
	{ id: "transcribe", label: "Listening to the sung words on the server" },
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
	/** The video to show, muted. Undefined for audio uploads. */
	video?: Blob;
	/** Backing track without vocals. */
	bgm: Blob;
	/** Isolated vocals, kept as the reference for pitch scoring. */
	vocals: Blob;
	/** Notes sung in the vocals, which the singer is scored against. */
	notes: Note[];
	/** Lyrics in LRC format. Review before use, especially transcribed ones. */
	lrc: string;
	lyricsSource: LyricsSource;
	/** Lines left out or sung again when the lyrics were matched to the singing. */
	lyricsChanges?: LyricsChanges;
}

export interface SongInfo {
	title: string;
	artist: string;
	/** Plain lyrics pasted in, timed to the singing instead of looking them up. */
	lyrics?: string;
}

/** 16 kHz mono for Whisper. */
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

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function toMono(audio: StereoAudio): Float32Array {
	return audio.left.map((left, i) => (left + audio.right[i]) / 2);
}

export async function runPipeline(
	file: File,
	{ title, artist, lyrics: pasted }: SongInfo,
	onUpdate: (update: StepUpdate) => void,
): Promise<PipelineResult> {
	const reporter =
		(step: StepId) =>
		(progress: number | null, detail?: string) =>
			onUpdate({ step, status: "active", progress, detail });
	const done = (step: StepId, detail?: string) => onUpdate({ step, status: "done", progress: 1, detail });
	const skip = (step: StepId) => onUpdate({ step, status: "skipped", progress: null });

	reporter("extract")(0);
	const mix = await extractAudio(file, reporter("extract"));
	done("extract");

	// Before the rest: FFmpeg runs one command at a time, and encoding uses it later.
	let video: Blob | undefined;
	if (isAudioUpload(file.type, file.name)) skip("mute");
	else {
		reporter("mute")(0);
		try {
			video = await muteVideo(file, reporter("mute"));
			done("mute");
		} catch (err) {
			console.warn("Couldn't remove the video's sound, keeping it as is:", err);
			video = file;
			done("mute", "Kept the original");
		}
	}

	const pastedText = pasted ? pastedLines(pasted) : [];
	if (pastedText.length) skip("lyricsLookup");
	else reporter("lyricsLookup")(null);
	const lookup = pastedText.length
		? Promise.resolve([])
		: findSyncedLyrics(title, artist, mix.left.length / mix.sampleRate).then((found) => {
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

	// Lyrics, notes and MP3 encoding run in parallel.
	const lyrics = (async (): Promise<Pick<PipelineResult, "lrc" | "lyricsSource" | "lyricsChanges">> => {
		// The version of the lyrics whose timing fits the vocals best.
		const best = bestAlignedLyrics(await lookup, vocalsMono, stems.vocals.sampleRate);
		// The studio recording itself: its lyrics already fit, and matching to misheard words only breaks them.
		if (best && isSameRecording(best.found, mix.left.length / mix.sampleRate)) {
			skip("transcribe");
			return { lrc: best.lrc, lyricsSource: "lrclib" };
		}

		// Whisper can't report progress, only that it's working.
		reporter("transcribe")(null);
		let heard: Awaited<ReturnType<typeof transcribeLyrics>>;
		try {
			// From the lyrics when there are some: whisper's own guess can mishear the language.
			const text = pastedText.length ? pastedText.join("\n") : best?.found.lrc;
			heard = await transcribeLyrics(await toWhisperInput(stems.vocals), WHISPER_SAMPLE_RATE, text ? guessLanguage(text) : undefined);
		} catch (error) {
			if (!best) throw error;
			skip("transcribe");
			return { lrc: best.lrc, lyricsSource: "lrclib" };
		}
		if (pastedText.length) {
			const timed = matchLyrics(pastedText, heard.words);
			if (timed) {
				done("transcribe", `Pasted lyrics timed, ${count(timed.changes.dropped.length, "line")} not heard`);
				return { lrc: timed.lrc, lyricsSource: "pasted", lyricsChanges: timed.changes };
			}
			// Keeps the upload; the lyrics can be pasted again in the editor.
			done("transcribe", "Pasted lyrics didn't match the singing, so these are transcribed");
			return { lrc: heard.lrc, lyricsSource: "whisper" };
		}
		if (!best) {
			done("transcribe");
			return { lrc: heard.lrc, lyricsSource: "whisper" };
		}

		// A music video may skip or repeat lines; then the lyrics follow what's sung.
		// The unshifted lyrics: the aligned ones can lose lines the vocals didn't fit.
		const timed = parseLrcLines(best.found.lrc);
		const matched = matchLyrics(
			timed.map((line) => line.text),
			heard.words,
			timed.map((line) => line.time),
		);
		if (!matched) {
			done("transcribe", "Lyrics timed to the vocals only");
			return { lrc: best.lrc, lyricsSource: "lrclib" };
		}
		const { dropped, repeated } = matched.changes;
		if (dropped.length > 0 || repeated.length > 0) {
			done("transcribe", `Matched to the singing: ${count(dropped.length, "line")} left out, ${count(repeated.length, "repeat")} added`);
			return { lrc: matched.lrc, lyricsSource: "lrclib", lyricsChanges: matched.changes };
		}
		done("transcribe", "Lyrics already match the singing");
		return { lrc: matched.lrc, lyricsSource: "lrclib" };
	})();

	const notes = (async () => {
		reporter("notes")(null);
		// A copy: the worker takes ownership of the buffer.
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

	const [lyricsResult, { bgm, vocals }, notesResult] = await Promise.all([lyrics, encode, notes]);
	return { video, bgm, vocals, notes: notesResult, ...lyricsResult };
}
