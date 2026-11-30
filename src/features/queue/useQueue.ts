// Shared song queue. Anyone in the party can add, remove, reorder and skip;
// the server broadcasts the new order to everyone via 'room:state'.
import type { QueueItem } from "../../../shared/events";
import { hasCover, type SongRecord } from "../../../shared/songs";
import { useLobby } from "../lobby/useLobby";

export interface SongRef {
	id: string;
	title: string;
	artist: string;
	cover?: SongRecord["cover"];
}

export interface Queue {
	/** Up next, in order. */
	items: QueueItem[];
	/** The song on stage, if any. */
	current: QueueItem | null;
	add(song: SongRef): void;
	remove(queueItemId: string): void;
	move(queueItemId: string, toIndex: number): void;
	/** Ends the current song and puts the next one up. */
	skip(): void;
	/** Ends the current song and leaves the queue as it is. */
	stop(): void;
}

export function useQueue(): Queue {
	const { room, socket } = useLobby();
	return {
		items: room?.queue ?? [],
		current: room?.current ?? null,
		add: (song) =>
			socket.emit("queue:add", {
				songId: song.id,
				title: song.title,
				artist: song.artist,
				cover: hasCover(song),
			}),
		remove: (id) => socket.emit("queue:remove", id),
		move: (id, toIndex) => socket.emit("queue:move", id, toIndex),
		skip: () => socket.emit("queue:skip"),
		stop: () => socket.emit("queue:stop"),
	};
}
