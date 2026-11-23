// Gets the next queued song (and its notes) ready while the current one plays.
import { useEffect } from "react";
import type { RoomState } from "../../../shared/events";
import { getSong, type StoredSong } from "../../songs/library";
import { ensureNotes } from "../extraction/savedSongs";
import { NOTES_VERSION } from "../scoring/referenceNotes";

const prepared = new Map<string, Promise<StoredSong>>();

function prepare(songId: string): Promise<StoredSong> {
	return getSong(songId).then((stored) =>
		stored.notesVersion === NOTES_VERSION
			? stored
			: ensureNotes(stored).catch((err) => {
					console.error("Couldn't find the song's notes:", err);
					return stored;
				}),
	);
}

/** Starts getting a song ready, once. */
function prefetchSong(songId: string) {
	if (prepared.has(songId)) return;
	const song = prepare(songId);
	// A failed prefetch is simply tried again when the song comes on.
	song.catch(() => prepared.delete(songId));
	prepared.set(songId, song);
}

/** The song with up-to-date notes, from the prefetch if there was one (used once, so edits show next time). */
export function takePreparedSong(songId: string): Promise<StoredSong> {
	let song = prepared.get(songId);
	if (!song) prepared.set(songId, (song = prepare(songId)));
	// Not right away: React's dev double-run asks twice in a row.
	window.setTimeout(() => prepared.get(songId) === song && prepared.delete(songId), 0);
	return song;
}

export function usePrefetchNext(room: RoomState | null) {
	const nextId = room?.queue[0]?.songId;
	useEffect(() => {
		if (nextId) prefetchSong(nextId);
	}, [nextId]);
}
