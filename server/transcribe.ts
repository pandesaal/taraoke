// Transcribes sung vocals into time-synced lyrics with whisper.cpp.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { MODEL_OBJECT, WHISPER_CPP_MAIN_PATH, WHISPER_CPP_PATH } from "nodejs-whisper/dist/constants.js";
import { wordsToLrc, type TimedWord } from "../shared/lrc.ts";

const run = promisify(execFile);
// A CommonJS module: its default export is under .default when imported from ESM.

type ModelName = keyof typeof MODEL_OBJECT;

// whisper.cpp's names for the attention heads used for DTW timestamps.
const DTW_PRESETS: Partial<Record<ModelName, string>> = {
	tiny: "tiny",
	"tiny.en": "tiny.en",
	base: "base",
	"base.en": "base.en",
	small: "small",
	"small.en": "small.en",
	medium: "medium",
	"medium.en": "medium.en",
	"large-v1": "large.v1",
	"large-v3-turbo": "large.v3.turbo",
};

const MODEL = (process.env.WHISPER_MODEL ?? "small") as ModelName;
const LANGUAGE = process.env.WHISPER_LANGUAGE || "auto";
const BINARY = path.join(WHISPER_CPP_PATH, WHISPER_CPP_MAIN_PATH);
const MODEL_PATH = path.join(WHISPER_CPP_PATH, "models", MODEL_OBJECT[MODEL] ?? "");

let setup: Promise<void> | null = null;

import { createWriteStream } from "node:fs";
import { stat, rename, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

// Direct HuggingFace URL mapping for ggml models
async function downloadModel(modelName: ModelName, destinationPath: string) {
	const fileName = MODEL_OBJECT[modelName];
	if (!fileName) throw new Error(`Unknown model: ${modelName}`);

	const url = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${fileName}`;
	const tempPath = `${destinationPath}.tmp`;

	console.log(`[whisper] Downloading ${fileName} from Hugging Face...`);

	const res = await fetch(url, { redirect: "follow" });
	if (!res.ok || !res.body) {
		throw new Error(`Failed to download model: ${res.status} ${res.statusText}`);
	}

	// Stream directly to disk
	await pipeline(Readable.fromWeb(res.body), createWriteStream(tempPath));

	// Basic sanity check: verify it's not a small error text file
	const fileStats = await stat(tempPath);
	if (fileStats.size < 10_000_000) {
		// All Whisper models are > 70MB
		await unlink(tempPath);
		throw new Error(
			`Downloaded model file is suspiciously small (${fileStats.size} bytes). Download likely failed.`,
		);
	}

	await rename(tempPath, destinationPath);
	console.log(`[whisper] Successfully downloaded ${fileName}`);
}

/** Downloads the model and compiles whisper.cpp the first time. Takes a few minutes. */
export function prepareWhisper() {
	setup ??= (async () => {
		if (!(MODEL in MODEL_OBJECT)) {
			throw new Error(
				`Unknown WHISPER_MODEL "${MODEL}". Use one of: ${Object.keys(MODEL_OBJECT).join(", ")}`,
			);
		}

		// 1. Download model with validation
		if (!existsSync(MODEL_PATH)) {
			await downloadModel(MODEL, MODEL_PATH);
		}

		// 2. Build whisper-cli if missing
		if (!existsSync(BINARY)) {
			console.log("[whisper] Compiling whisper.cpp...");
			await run("make", ["-j"], { cwd: WHISPER_CPP_PATH, maxBuffer: 64 * 1024 * 1024 });
		}

		console.log(`[whisper] Ready (model: ${MODEL}, language: ${LANGUAGE})`);
	})().catch((err) => {
		setup = null;
		throw err;
	});
	return setup;
}

interface WhisperToken {
	text: string;
	/** DTW timestamp in centiseconds. */
	t_dtw: number;
}

interface WhisperSegment {
	text: string;
	offsets: { from: number; to: number };
	tokens?: WhisperToken[];
}

// Music notes, which whisper puts around sung lines.
const NOTES = /[♪♫♬]/g;
const MAX_TAG_WORDS = 4;

function toWords(segments: WhisperSegment[]): TimedWord[] {
	const words: TimedWord[] = [];
	// Words left in a non-speech tag like "[Music]" or "(phone ringing)"; capped in case it never closes.
	let tagLeft = 0;
	for (const segment of segments) {
		const text = segment.text.replace(NOTES, "").trim();
		if (!text) continue;
		if (tagLeft > 0 || /^[[(]/.test(text)) {
			tagLeft = /[\])]$/.test(text) ? 0 : (tagLeft || MAX_TAG_WORDS) - 1;
			continue;
		}
		// Special tokens such as [_BEG_] or [_TT_150] have no timing of their own.
		const firstToken = segment.tokens?.find((t) => !t.text.startsWith("[_") && t.t_dtw >= 0);
		const start = firstToken ? firstToken.t_dtw / 100 : segment.offsets.from / 1000;
		const duration = (segment.offsets.to - segment.offsets.from) / 1000;
		words.push({ text, start, end: start + duration });
	}
	// DTW only gives reliable start times, so a word ends no later than the next one starts.
	words.forEach((word, i) => {
		const next = words[i + 1];
		if (next) word.end = Math.max(word.start, Math.min(word.end, next.start));
	});
	return words;
}

// whisper.cpp uses all CPU/GPU resources, so transcriptions run one at a time.
let queue: Promise<unknown> = Promise.resolve();

// The app's song languages, as whisper names them.
const WHISPER_LANGUAGES: Record<string, string> = { en: "en", fil: "tl" };

/** Transcribes a WAV file into LRC lyrics plus timed words. `language` is a song language, when known. */
export function transcribe(wav: Buffer, language?: string): Promise<{ lrc: string; words: TimedWord[] }> {
	// Auto-detection can mishear sung vocals as another language entirely.
	const whisperLanguage = (language && WHISPER_LANGUAGES[language]) || LANGUAGE;
	const job = queue.then(async () => {
		await prepareWhisper();
		const dir = await mkdtemp(path.join(tmpdir(), "taraoke-"));
		try {
			const input = path.join(dir, "input.wav");
			const audio = path.join(dir, "audio.wav");
			const output = path.join(dir, "lyrics");
			await writeFile(input, wav);
			await run("ffmpeg", [
				"-nostats",
				"-loglevel",
				"error",
				"-y",
				"-i",
				input,
				"-ar",
				"16000",
				"-ac",
				"1",
				"-c:a",
				"pcm_s16le",
				audio,
			]);

			const dtw = DTW_PRESETS[MODEL];
			await run(
				BINARY,
				[
					"--model",
					MODEL_PATH,
					"--file",
					audio,
					"--language",
					whisperLanguage,
					"--max-len",
					"1", // one word per segment
					"--split-on-word",
					// No --suppress-nst: without ♪ whisper skips whole sung stretches.
					"--max-context",
					"0", // one misheard window doesn't derail the next
					"--output-json-full",
					"--output-file",
					output,
					"--no-prints",
					...(dtw ? ["--dtw", dtw] : []),
				],
				{ cwd: WHISPER_CPP_PATH, maxBuffer: 64 * 1024 * 1024 },
			);
			const result = JSON.parse(await readFile(`${output}.json`, "utf8")) as {
				transcription: WhisperSegment[];
			};
			const words = toWords(result.transcription);
			return { lrc: wordsToLrc(words), words };
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
	queue = job.catch(() => {});
	return job;
}
