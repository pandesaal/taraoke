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
	/** Whether the song has an album cover (see SongRecord.cover). */
	cover?: boolean;
	/** Player id. */
	addedBy: string;
}

/**
 * Solo: one singer, like a karaoke machine at home (Versus starts off). A second
 * guest joining turns it into a Group party. Group: up to MAX_GUESTS; more needs
 * Premium (a demo paywall in the prototype).
 */
export type PartyMode = "solo" | "group";
export const MAX_GUESTS = 10;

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
	/** Goes up each time the song (re)starts, so phones know to reset their scores. */
	attempt: number;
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

/**
 * Who's singing the song on stage, picked on the "Who's singing?" screen before
 * it starts. Every device deals the verses from this the same way (see
 * src/features/parts/parts.ts), so only the singers are sent.
 */
export interface Lineup {
	queueItemId: string;
	/** Player ids, in the order their verses are dealt: shuffled, and reshuffled on request. */
	singers: string[];
}

export interface RoomState {
	pin: string;
	name: string;
	mode: PartyMode;
	/** Versus: individual scores and rankings. Off: one shared score for all. */
	versus: boolean;
	players: Player[];
	/** Up next, in order. */
	queue: QueueItem[];
	/** The song on stage, if any. */
	current: QueueItem | null;
	playback: Playback | null;
	/** Who's singing the song on stage. */
	lineup: Lineup | null;
	/** Finished songs, most recent last. */
	results: SongResult[];
}

/** What a device needs to rejoin its room after a refresh or a dropped connection. */
export interface Session {
	pin: string;
	playerId: string;
	token: string;
}

/** Why joining failed. "full": the party has MAX_GUESTS guests, so Premium is offered. */
export type JoinErrorCode = "not-found" | "full" | "ended";

export type JoinResult =
	| { ok: true; state: RoomState; session: Session }
	| { ok: false; error: string; code?: JoinErrorCode };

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
	/** Sent to the host only: someone couldn't join because the party is full. */
	"room:full": (name: string) => void;
	/** Sent to the host only: someone asked to play, pause or restart. */
	"playback:command": (command: PlaybackCommand) => void;
	"singer:update": (update: SingerUpdate) => void;
}

export interface ClientToServerEvents {
	/** Server time in ms, for clock sync. */
	"time:ping": (ack: (serverNow: number) => void) => void;

	"room:create": (options: { name: string; mode: PartyMode }, ack: (result: JoinResult) => void) => void;
	"room:join": (options: { pin: string; name: string }, ack: (result: JoinResult) => void) => void;
	"room:resume": (session: Session, ack: (result: JoinResult) => void) => void;
	"room:leave": () => void;
	/** Host only. */
	"room:settings": (settings: { name?: string; versus?: boolean }) => void;
	"room:kick": (playerId: string) => void;
	"room:end": () => void;

	"queue:add": (song: { songId: string; title: string; artist: string; cover?: boolean }) => void;
	"queue:remove": (queueItemId: string) => void;
	"queue:move": (queueItemId: string, toIndex: number) => void;
	/** Ends the current song (if any) and puts the next one on stage. */
	"queue:skip": () => void;

	/** Anyone, before the song starts: adds a singer to the lineup, or takes them out. */
	"lineup:toggle": (playerId: string) => void;
	/** Anyone, before the song starts: deals the verses in a new order. */
	"lineup:shuffle": () => void;

	/** Anyone: relayed to the host, which owns playback. */
	"playback:command": (command: PlaybackCommand) => void;
	/** Host only. */
	"playback:report": (playback: Playback) => void;

	"singer:update": (update: Omit<SingerUpdate, "playerId">) => void;
	"singer:final": (result: { queueItemId: string; score: number; sang: boolean }) => void;
}
