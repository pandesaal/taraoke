// Types shared by the React client (src/) and the lobby server (server/).
import type { QuizState } from "./quiz.ts";
import type { PartySummary } from "./standings.ts";

export type Role = "host" | "singer";

export interface Player {
	/** Stable across reconnects (unlike the socket id). */
	id: string;
	name: string;
	/** Brand colour for the player's icon, unique within the room. */
	color: string;
	role: Role;
	connected: boolean;
	/** Set once a signed-in device links its account: the player then shows the account's picture. */
	account?: { id: string; avatar: string | null; avatarVersion: number; premium?: boolean };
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

/** Solo: one singer, like a karaoke machine at home (Versus starts off). */
export type PartyMode = "solo" | "group";
/** Guests a Group party takes: more when the host's account is Premium (a demo in the prototype). */
export const FREE_GUESTS = 4;
export const PREMIUM_GUESTS = 20;

export type PlaybackStatus = "loading" | "ready" | "playing" | "paused" | "finished";

/** The song on the host, as the host last reported it. */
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
	/** Stretches skipped by scrubbing and not played since, as [fromMs, toMs]. They aren't scored. */
	skipped: [number, number][];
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
	artist: string;
	scores: SongScore[];
}

/** Who's singing the song on stage, picked on the "Who's singing?" screen before it starts. */
export interface Lineup {
	queueItemId: string;
	/** Player ids, in the order their verses are dealt: shuffled, and reshuffled on request. */
	singers: string[];
}

/** How the host plays the backing track. Anyone in the party can change it. */
export interface AudioSettings {
	/** Backing track volume, 0 to 1. */
	volume: number;
	/** Key change in semitones. */
	transpose: number;
	/** Tuning: the pitch of A4 in Hz (440 is standard). */
	tuning: number;
	/** Playback speed (1 is normal). */
	speed: number;
}

export const DEFAULT_AUDIO: AudioSettings = { volume: 1, transpose: 0, tuning: 440, speed: 1 };
export const AUDIO_RANGE = {
	volume: { min: 0, max: 1, step: 0.05 },
	transpose: { min: -6, max: 6, step: 1 },
	tuning: { min: 430, max: 450, step: 1 },
	speed: { min: 0.75, max: 1.25, step: 0.05 },
} as const;

/** Semitones the song is shifted by: the transpose plus the tuning. */
export function keyShift(audio: AudioSettings) {
	return audio.transpose + 12 * Math.log2(audio.tuning / 440);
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
	audio: AudioSettings;
	/** Most guests allowed: FREE_GUESTS, or PREMIUM_GUESTS when the host's account is Premium. */
	guestLimit: number;
	/** Online: everyone hears the song on their own phone, wherever they are. Otherwise one screen plays it in the room. */
	online: boolean;
	/** The host's camera records highlights (choruses, with a 3-2-1 first). */
	highlights: boolean;
	/** Highlight clips uploaded so far; goes up with each one, so screens know to fetch. */
	clipCount: number;
	/** Finished songs, most recent last. */
	results: SongResult[];
	/** Guess the Song, while it's on. The karaoke queue waits meanwhile. */
	quiz: QuizState | null;
}

/** What a device needs to rejoin its room after a refresh or a dropped connection. */
export interface Session {
	pin: string;
	playerId: string;
	token: string;
}

/** Why joining failed. "full": the party is at its guest limit, so Premium is offered. */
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
	/** Loudest mic level (RMS, 0 to 1) since the last update, for spotting hype moments. */
	level?: number;
}

export type PlaybackCommand = "play" | "pause" | "restart";

/** Emoji anyone can send; they float up on the big screen. */
export const REACTIONS = ["🔥", "👏", "😍", "😂", "🎉", "💯"] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface ServerToClientEvents {
	"room:state": (state: RoomState) => void;
	/** The party ended, or this device was removed from it. */
	"room:closed": (reason: string, summary?: PartySummary) => void;
	/** Sent to the host only: someone couldn't join because the party is full. */
	"room:full": (name: string) => void;
	/** Sent to the host only: someone asked to play, pause or restart. */
	"playback:command": (command: PlaybackCommand) => void;
	/** Sent to the host only: someone scrubbed to song time `ms`. */
	"playback:seek": (ms: number) => void;
	"singer:update": (update: SingerUpdate) => void;
	"reaction": (reaction: { playerId: string; emoji: Reaction }) => void;
}

export interface ClientToServerEvents {
	/** Server time in ms, for clock sync. */
	"time:ping": (ack: (serverNow: number) => void) => void;

	"room:create": (options: { name: string; mode: PartyMode; online?: boolean }, ack: (result: JoinResult) => void) => void;
	"room:join": (options: { pin: string; name: string }, ack: (result: JoinResult) => void) => void;
	"room:resume": (session: Session, ack: (result: JoinResult) => void) => void;
	"room:leave": () => void;
	/** Host only. */
	"room:settings": (settings: { name?: string; versus?: boolean; highlights?: boolean }) => void;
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

	/** Anyone. Key, tuning and speed only change while no song is playing. */
	"audio:settings": (settings: Partial<AudioSettings>) => void;

	/** Anyone, while a song is playing or paused: jumps to song time `ms`. Relayed to the host. */
	"playback:seek": (ms: number) => void;

	/** Anyone: relayed to the host, which owns playback. */
	"playback:command": (command: PlaybackCommand) => void;
	/** Host only. */
	"playback:report": (playback: Playback) => void;

	"singer:update": (update: Omit<SingerUpdate, "playerId">) => void;
	/** No rate limit: spamming is part of the fun. */
	"reaction:send": (emoji: Reaction) => void;
	"singer:final": (result: { queueItemId: string; score: number; sang: boolean }) => void;

	/** Host only: starts Guess the Song with 5, 10 or 15 rounds. */
	"quiz:start": (options: { rounds: number }, ack: (result: { ok: true } | { ok: false; error: string }) => void) => void;
	/** Host only: ends it and goes back to karaoke. */
	"quiz:stop": () => void;
	/** Singers: the first buzz gets to answer. */
	"quiz:buzz": () => void;
	/** What the buzzing player sang or said, as their phone transcribed it. */
	"quiz:answer": (text: string) => void;
	/** The buzzing player: this phone can't listen, so the host judges by ear. */
	"quiz:ask-host": () => void;
	/** Host only, while judging: the song, so the host knows what to listen for. */
	"quiz:peek": (ack: (song: { title: string; artist: string } | null) => void) => void;
	/** Host only, while judging. */
	"quiz:judge": (correct: boolean) => void;
}
