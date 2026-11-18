// Songs in the songbook, as the server's /api/songs routes send and take them.
import type { SongLanguage } from "./language.ts";

export const SONG_FILE_KINDS = ["video", "bgm", "vocals"] as const;
/** video: the uploaded file (a music video, or just audio such as an MP3). bgm: backing track. vocals: isolated vocals. */
export type SongFileKind = (typeof SONG_FILE_KINDS)[number];
/** Every file a song can have: the uploads above, plus the album cover the server finds itself (optional). */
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
	/** Guessed from the lyrics on upload (and for older songs, when read); changeable locally. */
	language?: SongLanguage;
	/** MIME type and name of the uploaded file, to tell audio-only uploads from videos. */
	videoType: string;
	videoName: string;
	/** Album cover, found on iTunes and served as the "cover" file. */
	cover?: "itunes" | "none";
	/** Which files have finished uploading. A song is only listed once all of them have. */
	files: SongFileKind[];
}

/** Fields that can be changed after a song is added. */
export type SongUpdate = Partial<Pick<SongRecord, "title" | "artist" | "lrc" | "lyricsSource" | "language" | "notes" | "notesVersion">>;
