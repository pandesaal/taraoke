import type { Note } from "../features/scoring/referenceNotes";

export interface Song {
	id: string;
	title: string;
	artist: string;
	/** Background video. Leave undefined for a plain background. */
	videoSrc?: string;
	/** No video of its own (an audio upload): background clips play instead. */
	background?: boolean;
	/** Album cover, shown behind the background clips while they load. */
	coverSrc?: string;
	/** Backing track (music without vocals). Leave undefined for silence. */
	bgmSrc?: string;
	/** Time-synced lyrics in LRC format ([mm:ss.xx] text). */
	lrc: string;
	/** Notes of the original vocals, for scoring. Without them the song isn't scored. */
	notes?: Note[];
}
