// Songs in the songbook, as the server's /api/songs routes send and take them.
import type { SongLanguage } from "./language.ts";

export const SONG_FILE_KINDS = ["video", "bgm", "vocals"] as const;
/** video: the upload's picture, muted (none for audio uploads). bgm: backing track. vocals: isolated vocals. */
export type SongFileKind = (typeof SONG_FILE_KINDS)[number];
/** The uploads plus the optional album cover. */
export type StoredFileKind = SongFileKind | "cover";

export interface SongNote {
	startMs: number;
	endMs: number;
	/** MIDI note number (A4 = 69). */
	midi: number;
}

/** Looked up on LRCLIB, transcribed by Whisper, or pasted and timed to the vocals. */
export const LYRICS_SOURCES = ["lrclib", "whisper", "pasted"] as const;
export type LyricsSource = (typeof LYRICS_SOURCES)[number];

export interface SongRecord {
	id: string;
	title: string;
	artist: string;
	createdAt: number;
	lrc: string;
	/** Notes to score against. Missing on songs saved before scoring was added. */
	notes?: SongNote[];
	/** NOTES_VERSION the notes were extracted with. Missing means version 1. */
	notesVersion?: number;
	/** Missing on songs saved before lyrics lookup was added (those were transcribed). */
	lyricsSource?: LyricsSource;
	/** Guessed from the lyrics; editable locally. */
	language?: SongLanguage;
	/** MIME type and name of the uploaded file, to tell audio-only uploads from videos. */
	videoType: string;
	videoName: string;
	/** Album cover, found on iTunes or uploaded, served as the "cover" file. */
	cover?: "itunes" | "uploaded" | "none";
	/** Which files have finished uploading. A song is only listed once all of them have (no video for audio uploads). */
	files: SongFileKind[];
}

/** Fields that can be changed after a song is added. */
export type SongUpdate = Partial<Pick<SongRecord, "title" | "artist" | "lrc" | "lyricsSource" | "language" | "notes" | "notesVersion">>;

/** Whether an upload is audio only (e.g. an MP3), so the song has no video of its own. */
export function isAudioUpload(type: string, name: string) {
	if (type) return type.startsWith("audio/");
	return /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus)$/i.test(name);
}

export const hasCover = (song: Pick<SongRecord, "cover"> | undefined) =>
	song?.cover === "itunes" || song?.cover === "uploaded";

/** Cover images that can be uploaded, and how big. */
export const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const COVER_MAX_BYTES = 5 * 1024 * 1024;
