// Brings songs saved by older versions of the pipeline up to date, from the
// vocals MP3 saved with them: songs saved before scoring have no notes, older
// songs have notes from an earlier extraction, and lyrics looked up before
// line-by-line alignment were only shifted by one offset.
import { saveSong, type StoredSong } from "../../songs/library";
import { NOTES_VERSION } from "../scoring/referenceNotes";
import { alignLyrics, findSyncedLyrics } from "./fetchLyrics";
import { extractNotesInWorker } from "./workerClient";

const SAMPLE_RATE = 44100;

async function decodeVocals(song: StoredSong) {
	const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
	const audio = await context.decodeAudioData(await song.vocals.arrayBuffer());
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
	const updated = { ...song, notes, notesVersion: NOTES_VERSION };
	await saveSong(updated);
	return updated;
}

/** Looks the lyrics up on LRCLIB again and aligns them to the video. Null when not listed. */
export async function resyncLyrics(song: StoredSong): Promise<string | null> {
	const { mono, sampleRate } = await decodeVocals(song);
	const found = await findSyncedLyrics(song.title, song.artist, mono.length / sampleRate);
	return found && alignLyrics(found.lrc, mono, sampleRate, found.duration);
}
