import type { Note } from "../features/scoring/referenceNotes";
import { backgroundFor } from "./backgrounds";
import placeholderLrc from "./placeholder.lrc?raw";

export interface Song {
	id: string;
	title: string;
	artist: string;
	/** Background video. Leave undefined for a plain background. */
	videoSrc?: string;
	/**
	 * True when the video is a looping background (see backgrounds.ts) rather than
	 * the song's own music video, so it isn't kept in time with the song.
	 */
	videoLoops?: boolean;
	/** Backing track (music without vocals). Leave undefined for silence. */
	bgmSrc?: string;
	/** Time-synced lyrics in LRC format ([mm:ss.xx] text). */
	lrc: string;
	/** Notes of the original vocals, for scoring. Without them the song isn't scored. */
	notes?: Note[];
}

// Stand-in until real songs are uploaded by the project admins.
export const placeholderSong: Song = {
	id: "placeholder",
	title: "Placeholder Song",
	artist: "Tara-oke",
	videoSrc: backgroundFor("placeholder"),
	videoLoops: true,
	lrc: placeholderLrc,
};
