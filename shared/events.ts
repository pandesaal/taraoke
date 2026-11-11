// Types shared by the React client (src/) and the lobby server (server/).
// Socket.IO uses these maps to type-check event names and payloads on both ends.
// See docs/party-plan.md for how a local party works.

export type Role = "host" | "singer";

export interface Player {
	/** Stable across reconnects (unlike the socket id). */
	id: string;
	name: string;
	/** Brand colour for the player's icon, unique within the room. */
	color: string;
	role: Role;
	connected: boolean;
}

export interface QueueItem {
	id: string;
	songId: string;
	title: string;
	artist: string;
	/** Player id. */
	addedBy: string;
}

/** Guest limits a party can be created with. 20 is the locked premium tier. */
export const GUEST_LIMITS = [5, 10, 20] as const;
export type GuestLimit = (typeof GUEST_LIMITS)[number];
export const PREMIUM_GUEST_LIMIT: GuestLimit = 20;

export type PlaybackStatus = "loading" | "ready" | "playing" | "paused" | "finished";

/**
 * The song on the host, as the host last reported it. Everyone works out the
 * current song time from it: `positionMs + (serverNow - at) * rate` while playing.
 */
export interface Playback {
	status: PlaybackStatus;
	/** Song time at `at`. Negative during the lead-in before the music. */
	positionMs: number;
	/** Server clock (ms) when `positionMs` was true. */
	at: number;
	rate: number;
	/** Length of the song, once the host knows it. */
	durationMs: number | null;
}

/** A singer's result for one song. */
export interface SongScore {
	playerId: string;
	/** 0 to 100. */
	score: number;
	/** Whether they sang at all; silent singers are left out of the team score. */
	sang: boolean;
}

export interface SongResult {
	queueItemId: string;
	songId: string;
	title: string;
	scores: SongScore[];
}

export interface RoomState {
	pin: string;
	name: string;
	guestLimit: GuestLimit;
	/** Versus: individual scores and rankings. Off: one shared score for all. */
	versus: boolean;
	players: Player[];
	/** Up next, in order. */
	queue: QueueItem[];
	/** The song on stage, if any. */
	current: QueueItem | null;
	playback: Playback | null;
	/** Finished songs, most recent last. */
	results: SongResult[];
}

/** What a device needs to rejoin its room after a refresh or a dropped connection. */
export interface Session {
	pin: string;
	playerId: string;
	token: string;
}

export type JoinResult = { ok: true; state: RoomState; session: Session } | { ok: false; error: string };

/** Live update from a singer's phone, about 10 times a second while a song plays. */
export interface SingerUpdate {
	playerId: string;
	queueItemId: string;
	/** Smoothed MIDI pitch, or null when not singing. Song time is `timeMs`. */
	timeMs: number;
	midi: number | null;
	/** Score so far, 0 to 100, over the notes that have been sung up to now. */
	score: number;
	sang: boolean;
	micOn: boolean;
}

export type PlaybackCommand = "play" | "pause" | "restart";

export interface ServerToClientEvents {
	"room:state": (state: RoomState) => void;
	/** The party ended, or this device was removed from it. */
	"room:closed": (reason: string) => void;
	/** Sent to the host only: someone asked to play, pause or restart. */
	"playback:command": (command: PlaybackCommand) => void;
	"singer:update": (update: SingerUpdate) => void;
}

export interface ClientToServerEvents {
	/** Server time in ms, for clock sync. */
	"time:ping": (ack: (serverNow: number) => void) => void;

	"room:create": (options: { name: string; guestLimit: GuestLimit }, ack: (result: JoinResult) => void) => void;
	"room:join": (options: { pin: string; name: string }, ack: (result: JoinResult) => void) => void;
	"room:resume": (session: Session, ack: (result: JoinResult) => void) => void;
	"room:leave": () => void;
	/** Host only. */
	"room:settings": (settings: { name?: string; versus?: boolean }) => void;
	"room:kick": (playerId: string) => void;
	"room:end": () => void;

	"queue:add": (song: { songId: string; title: string; artist: string }) => void;
	"queue:remove": (queueItemId: string) => void;
	"queue:move": (queueItemId: string, toIndex: number) => void;
	/** Ends the current song (if any) and puts the next one on stage. */
	"queue:skip": () => void;

	/** Anyone: relayed to the host, which owns playback. */
	"playback:command": (command: PlaybackCommand) => void;
	/** Host only. */
	"playback:report": (playback: Playback) => void;

	"singer:update": (update: Omit<SingerUpdate, "playerId">) => void;
	"singer:final": (result: { queueItemId: string; score: number; sang: boolean }) => void;
}
