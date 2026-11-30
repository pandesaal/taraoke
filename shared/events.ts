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
	/** Set once a signed-in device links its account. */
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
/** Guest limits for Group parties, free and Premium. */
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
	/** Scrubbed-past stretches as [fromMs, toMs]; not scored. */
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

/** Who's singing the song on stage. */
export interface Lineup {
	queueItemId: string;
	/** Player ids, in the order verses are dealt. */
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

export const LYRICS_NUDGE = { step: 100, limit: 2000 } as const;

/** The nudge after moving it by `deltaMs`: whole steps, within ±limit. */
export function nudgeLyrics(currentMs: number, deltaMs: number): number {
	const { step, limit } = LYRICS_NUDGE;
	const next = Math.round((currentMs + deltaMs) / step) * step;
	return Math.min(limit, Math.max(-limit, next));
}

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
	/** FREE_GUESTS, or PREMIUM_GUESTS for a Premium host. */
	guestLimit: number;
	/** Online: each phone plays the song itself. */
	online: boolean;
	/** The host's camera records highlights (choruses, with a 3-2-1 first). */
	highlights: boolean;
	/** Highlight clips uploaded so far; goes up with each one, so screens know to fetch. */
	clipCount: number;
	/** Finished songs, most recent last. */
	results: SongResult[];
	/** Guess the Song, while it's on. The karaoke queue waits meanwhile. */
	quiz: QuizState | null;
	/** Live lyrics shift for the song on stage, in ms (positive = later). Back to 0 on every new song. */
	lyricsNudgeMs: number;
	/** How far the host's speakers lag the song, in ms, from the host's calibration (0 to HOST_OUTPUT_LIMIT_MS). */
	hostOutputMs: number;
}

/** The most speaker delay the host can set, in ms. */
export const HOST_OUTPUT_LIMIT_MS = 500;
/** The speaker delay before the host calibrates, in ms. */
export const DEFAULT_HOST_OUTPUT_MS = 60;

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
	/** Every pitch point since the last update, as [timeMs, midi]. Missing from older phones. */
	points?: [timeMs: number, midi: number | null][];
	/** The octave shift (a multiple of 12) the phone draws the singer's line with. */
	octaveShift?: number;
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
	"room:settings": (settings: { name?: string; versus?: boolean; highlights?: boolean; hostOutputMs?: number }) => void;
	"room:kick": (playerId: string) => void;
	"room:end": () => void;

	"queue:add": (song: { songId: string; title: string; artist: string; cover?: boolean }) => void;
	"queue:remove": (queueItemId: string) => void;
	"queue:move": (queueItemId: string, toIndex: number) => void;
	/** Ends the current song (if any) and puts the next one on stage. */
	"queue:skip": () => void;
	/** Anyone: ends the song on stage without playing the next one. */
	"queue:stop": () => void;

	/** Anyone, before the song starts: adds a singer to the lineup, or takes them out. */
	"lineup:toggle": (playerId: string) => void;
	/** Anyone, before the song starts: deals the verses in a new order. */
	"lineup:shuffle": () => void;

	/** Anyone. Key, tuning and speed only change while no song is playing. */
	"audio:settings": (settings: Partial<AudioSettings>) => void;

	/** Anyone, while a song is on: moves its lyrics by `deltaMs` (positive = later). */
	"lyrics:nudge": (deltaMs: number) => void;

	/** Anyone: jumps to song time `ms`. Relayed to the host. */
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
