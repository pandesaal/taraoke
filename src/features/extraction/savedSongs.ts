// Brings songs saved by older versions of the pipeline up to date.
import { fetchFile, updateSong, type StoredSong } from "../../songs/library";
import { NOTES_VERSION } from "../scoring/referenceNotes";
import { bestAlignedLyrics, findSyncedLyrics } from "./fetchLyrics";
import { matchLyrics, pastedLines, type MatchedLyrics } from "./matchLyrics";
import { transcribeLyrics } from "./transcribeLyrics";
import { WHISPER_SAMPLE_RATE } from "./types";
import { guessLanguage } from "../../../shared/language";
import { extractNotesInWorker } from "./workerClient";

const SAMPLE_RATE = 44100;

async function decodeVocals(song: StoredSong, sampleRate = SAMPLE_RATE) {
	const context = new OfflineAudioContext(1, 1, sampleRate);
	const audio = await context.decodeAudioData(await (await fetchFile(song.id, "vocals")).arrayBuffer());
	const mono = audio.getChannelData(0).slice();
	if (audio.numberOfChannels > 1) {
		const right = audio.getChannelData(1);
		for (let i = 0; i < mono.length; i++) mono[i] = (mono[i] + right[i]) / 2;
	}
	return { mono, sampleRate: audio.sampleRate };
}

export async function ensureNotes(song: StoredSong): Promise<StoredSong> {
	if (song.notes && song.notesVersion === NOTES_VERSION) return song;
	const { mono, sampleRate } = await decodeVocals(song);
	const notes = await extractNotesInWorker(mono, sampleRate);
	// Only the owner's computer may save them; elsewhere they're used this time only.
	return updateSong(song.id, { notes, notesVersion: NOTES_VERSION }).catch(() => ({ ...song, notes, notesVersion: NOTES_VERSION }));
}

/** Refetches the lyrics from LRCLIB and aligns them. */
export async function resyncLyrics(song: StoredSong): Promise<string | null> {
	const { mono, sampleRate } = await decodeVocals(song);
	const found = await findSyncedLyrics(song.title, song.artist, mono.length / sampleRate);
	return bestAlignedLyrics(found, mono, sampleRate)?.lrc ?? null;
}

/** Times pasted lyrics to the vocals. Null when they don't match. */
export async function timePastedLyrics(song: StoredSong, text: string): Promise<MatchedLyrics | null> {
	const lines = pastedLines(text);
	if (!lines.length) return null;
	const { mono } = await decodeVocals(song, WHISPER_SAMPLE_RATE);
	const { words } = await transcribeLyrics(mono, WHISPER_SAMPLE_RATE, guessLanguage(lines.join("\n")));
	return matchLyrics(lines, words);
}
