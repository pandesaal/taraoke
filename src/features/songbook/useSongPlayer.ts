import { useState } from "react";
import { toPlayableSong, type StoredSong } from "../../songs/library";
import type { Song } from "../../songs/song";
import { NOTES_VERSION } from "../scoring/referenceNotes";
import { ensureNotes } from "../extraction/savedSongs";

/**
 * Starts songs on the karaoke stage. Songs saved before the current note
 * extraction get their notes found first, which `onUpdated` is told about.
 */
export function useSongPlayer(onUpdated: (song: StoredSong) => void) {
	const [playing, setPlaying] = useState<Song | null>(null);
	/** ID of the song whose notes are being found, if any. */
	const [preparing, setPreparing] = useState<string | null>(null);

	const play = async (song: StoredSong, lrc = song.lrc) => {
		let ready = song;
		if (song.notesVersion !== NOTES_VERSION) {
			setPreparing(song.id);
			try {
				ready = await ensureNotes(song);
				onUpdated(ready);
			} catch (err) {
				// Still playable, just without a score.
				console.error("Couldn't find the song's notes:", err);
			} finally {
				setPreparing(null);
			}
		}
		setPlaying(toPlayableSong({ ...ready, lrc }));
	};

	return { playing, preparing, play, stop: () => setPlaying(null) };
}
