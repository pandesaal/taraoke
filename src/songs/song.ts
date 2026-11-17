import type { Note } from "../features/scoring/referenceNotes";

export interface Song {
	id: string;
	title: string;
	artist: string;
	/** Background video. Leave undefined for a plain background. */
	videoSrc?: string;
	/** The video is a looping background, so it isn't synced to the song. */
	videoLoops?: boolean;
	/** Backing track (music without vocals). Leave undefined for silence. */
	bgmSrc?: string;
	/** Time-synced lyrics in LRC format ([mm:ss.xx] text). */
	lrc: string;
	/** Notes of the original vocals, for scoring. Without them the song isn't scored. */
	notes?: Note[];
}
