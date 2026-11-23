// Transcribes the vocals on the server (whisper.cpp).
import { SERVER_URL } from "../../lib/serverUrl";
import type { SongLanguage } from "../../../shared/language";
import type { TimedWord } from "../../../shared/lrc";

/** Encodes mono samples as a 16-bit PCM WAV file. */
function encodeWav(samples: Float32Array, sampleRate: number): Blob {
	const buffer = new ArrayBuffer(44 + samples.length * 2);
	const view = new DataView(buffer);
	const writeString = (offset: number, text: string) => {
		for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
	};
	writeString(0, "RIFF");
	view.setUint32(4, 36 + samples.length * 2, true);
	writeString(8, "WAVE");
	writeString(12, "fmt ");
	view.setUint32(16, 16, true); // fmt chunk size
	view.setUint16(20, 1, true); // PCM
	view.setUint16(22, 1, true); // mono
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true); // bytes per second
	view.setUint16(32, 2, true); // bytes per sample
	view.setUint16(34, 16, true); // bits per sample
	writeString(36, "data");
	view.setUint32(40, samples.length * 2, true);
	for (let i = 0; i < samples.length; i++) {
		const s = Math.max(-1, Math.min(1, samples[i]));
		view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
	}
	return new Blob([buffer], { type: "audio/wav" });
}

/** Transcribes mono vocals into LRC lyrics, and each sung word with its timing. */
export async function transcribeLyrics(
	vocals: Float32Array,
	sampleRate: number,
	/** The song's language, when known; otherwise whisper guesses. */
	language?: SongLanguage,
): Promise<{ lrc: string; words: TimedWord[] }> {
	let response: Response;
	try {
		const query = language ? `?language=${language}` : "";
		response = await fetch(`${SERVER_URL}/api/transcribe${query}`, {
			method: "POST",
			headers: { "Content-Type": "audio/wav" },
			body: encodeWav(vocals, sampleRate),
		});
	} catch {
		throw new Error(`Can't reach the server at ${SERVER_URL} to transcribe lyrics. Is it running (npm run server)?`);
	}
	const result = (await response.json().catch(() => ({}))) as { lrc?: string; words?: TimedWord[]; error?: string };
	if (!response.ok || result.lrc === undefined) {
		throw new Error(`Lyrics transcription failed: ${result.error ?? response.statusText}`);
	}
	return { lrc: result.lrc, words: result.words ?? [] };
}
