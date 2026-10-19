// Processed songs, saved in the browser's IndexedDB (idb-keyval) so the
// pipeline only runs once per video.
import { createStore, del, entries, set } from "idb-keyval";
import type { Note } from "../features/scoring/referenceNotes";
import type { Song } from "./song";

export interface StoredSong {
	id: string;
	title: string;
	artist: string;
	createdAt: number;
	video: Blob;
	bgm: Blob;
	vocals: Blob;
	lrc: string;
	/** Notes to score against. Missing on songs saved before scoring was added; see ensureNotes(). */
	notes?: Note[];
	/** NOTES_VERSION the notes were extracted with. Missing means version 1. */
	notesVersion?: number;
	/** Missing on songs saved before lyrics lookup was added (those were transcribed). */
	lyricsSource?: "lrclib" | "whisper";
}

const store = createStore("taraoke", "songs");

export async function saveSong(song: StoredSong) {
	await set(song.id, song, store);
}

export async function deleteSong(id: string) {
	await del(id, store);
}

export async function listSongs(): Promise<StoredSong[]> {
	const all = await entries<string, StoredSong>(store);
	return all.map(([, song]) => song).sort((a, b) => b.createdAt - a.createdAt);
}

/** Creates playable object URLs. Call `release()` when the song is no longer shown. */
export function toPlayableSong(stored: StoredSong): { song: Song; release: () => void } {
	const videoSrc = URL.createObjectURL(stored.video);
	const bgmSrc = URL.createObjectURL(stored.bgm);
	return {
		song: {
			id: stored.id,
			title: stored.title,
			artist: stored.artist,
			videoSrc,
			bgmSrc,
			lrc: stored.lrc,
			notes: stored.notes,
		},
		release: () => {
			URL.revokeObjectURL(videoSrc);
			URL.revokeObjectURL(bgmSrc);
		},
	};
}
