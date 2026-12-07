// Party rooms over Socket.IO, kept in memory.
import { randomBytes, randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import {
	AUDIO_RANGE,
	DEFAULT_AUDIO,
	DEFAULT_HOST_OUTPUT_MS,
	FREE_GUESTS,
	HOST_OUTPUT_LIMIT_MS,
	nudgeLyrics,
	PREMIUM_GUESTS,
	REACTIONS,
	type ClientToServerEvents,
	type JoinResult,
	type Player,
	type RoomState,
	type ServerToClientEvents,
	type Session,
	type SongResult,
} from "../shared/events.ts";
import type { Account } from "../shared/accounts.ts";
import { recordScore } from "./history.ts";
import { partySummary } from "../shared/standings.ts";
import { QUIZ_ROUNDS } from "../shared/quiz.ts";
import { pickQuizSongs, QuizGame } from "./quiz.ts";
import { advance, shuffled, stopCurrent } from "./queueActions.ts";
import { cleanSingerUpdate } from "./singerUpdate.ts";
import { stampAt } from "../shared/playbackClock.ts";
import { warmSongFiles } from "./songs.ts";

type LobbyServer = Server<ClientToServerEvents, ServerToClientEvents>;
type LobbySocket = Socket<ClientToServerEvents, ServerToClientEvents>;

// Brand colours handed out to players in turn.
const PLAYER_COLORS = ["#fe27d6", "#f67a2b", "#ecf508", "#ff4101", "#fe2e9f", "#2bd8f6", "#7cf62b", "#a56bff"];
// How long a disconnected guest keeps their place (e.g. a locked phone).
const GUEST_GRACE_MS = 10 * 60_000;
// A room whose host has gone away is closed after this long.
const HOST_GRACE_MS = 20 * 60_000;
const MAX_NAME_LENGTH = 24;

interface Room {
	state: RoomState;
	/** Player id → reconnect token. */
	tokens: Map<string, string>;
	/** Player id → socket id, for connected players. */
	sockets: Map<string, string>;
	/** Player id → timer that removes them once their grace period ends. */
	leaving: Map<string, NodeJS.Timeout>;
	quiz?: QuizGame;
}

const rooms = new Map<string, Room>();

const MAX_SKIPS = 50;

function cleanSkips(skips: unknown): [number, number][] {
	if (!Array.isArray(skips)) return [];
	return skips
		.slice(0, MAX_SKIPS)
		.filter((r): r is [number, number] => Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) && r[0] < r[1]);
}

function newPin() {
	let pin: string;
	do pin = String(Math.floor(100000 + Math.random() * 900000));
	while (rooms.has(pin));
	return pin;
}

function cleanName(name: unknown, fallback: string) {
	const text = typeof name === "string" ? name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH) : "";
	return text || fallback;
}

function nextColor(room: Room) {
	const used = new Set(room.state.players.map((p) => p.color));
	return PLAYER_COLORS.find((color) => !used.has(color)) ?? PLAYER_COLORS[room.state.players.length % PLAYER_COLORS.length];
}

function guestCount(room: Room) {
	return room.state.players.filter((p) => p.role === "singer").length;
}

/** The lineup can only change before the song starts. */
function canChangeLineup(room: Room) {
	const status = room.state.playback?.status;
	return room.state.lineup !== null && (status === "loading" || status === "ready");
}

function saveScore(room: Room, userId: string, result: SongResult, playerId: string) {
	const score = result.scores.find((s) => s.playerId === playerId);
	if (!score?.sang) return;
	recordScore(userId, {
		queueItemId: result.queueItemId,
		songId: result.songId,
		title: result.title,
		artist: result.artist,
		score: score.score,
		party: room.state.name,
	});
}

/** Changes the friends features care about (see server/social.ts). */
export type LobbyEvent =
	| { type: "party"; pin: string; hostAccountId: string }
	| { type: "joined"; pin: string; accountId: string }
	| { type: "closed"; pin: string; hostAccountId: string | null };

let notify: (event: LobbyEvent) => void = () => {};
export function onLobbyEvent(listener: (event: LobbyEvent) => void) {
	notify = listener;
}

const hostOf = (room: Room) => room.state.players.find((p) => p.role === "host");

/** From the host's account, so upgrading mid-party lets more people in straight away. */
const guestLimit = (room: Room) => (hostOf(room)?.account?.premium ? PREMIUM_GUESTS : FREE_GUESTS);

/** Running parties whose host is signed in to one of these accounts. */
export function partiesHostedBy(accountIds: Set<string>) {
	return [...rooms.values()].flatMap((room) => {
		const hostAccount = hostOf(room)?.account?.id;
		return hostAccount && accountIds.has(hostAccount)
			? [{ pin: room.state.pin, name: room.state.name, hostAccountId: hostAccount, guests: guestCount(room) }]
			: [];
	});
}

/** The party with this PIN, if it's running: its name and its host's account. */
export function partyInfo(pin: string) {
	const room = rooms.get(pin);
	return room ? { name: room.state.name, hostAccountId: hostOf(room)?.account?.id ?? null } : null;
}

/** Who a party session belongs to, while it's still valid. */
export function sessionParty(session: Partial<Session> | null) {
	const room = rooms.get(String(session?.pin ?? ""));
	const player = room?.state.players.find((p) => p.id === session?.playerId);
	if (!room || !player || room.tokens.get(player.id) !== session?.token) return null;
	return {
		pin: room.state.pin,
		name: room.state.name,
		role: player.role,
		accountIds: room.state.players.flatMap((p) => (p.account ? [p.account.id] : [])),
	};
}

let clipAdded: (pin: string) => void = () => {};
/** A highlight was uploaded: everyone in the party fetches the list again. */
export function announceClip(pin: string) {
	clipAdded(pin);
}

let linkAccount: ((session: Session, account: Account) => boolean) | null = null;

/** Links a player to an account: its name, picture and score history. */
export function linkPlayerToAccount(session: Session, account: Account) {
	return linkAccount?.(session, account) ?? false;
}

export function attachLobby(io: LobbyServer) {
	const broadcast = (room: Room) => io.to(room.state.pin).emit("room:state", room.state);

	clipAdded = (pin) => {
		const room = rooms.get(pin);
		if (!room) return;
		room.state.clipCount += 1;
		broadcast(room);
	};

	linkAccount = (session, account) => {
		const room = rooms.get(String(session.pin));
		const player = room?.state.players.find((p) => p.id === session.playerId);
		if (!room || !player || room.tokens.get(player.id) !== session.token) return false;
		// The host doesn't sing, so it keeps its name; its account matters for Premium.
		if (player.role === "singer") player.name = account.displayName;
		player.account = { id: account.id, avatar: account.avatar, avatarVersion: account.avatarVersion, premium: account.premium };
		room.state.guestLimit = guestLimit(room);
		for (const result of room.state.results) saveScore(room, account.id, result, player.id);
		broadcast(room);
		notify(
			player.role === "host"
				? { type: "party", pin: room.state.pin, hostAccountId: account.id }
				: { type: "joined", pin: room.state.pin, accountId: account.id },
		);
		return true;
	};

	const closeRoom = (room: Room, reason: string) => {
		// Everyone gets the final standings.
		io.to(room.state.pin).emit("room:closed", reason, partySummary(room.state));
		io.in(room.state.pin).socketsLeave(room.state.pin);
		for (const timer of room.leaving.values()) clearTimeout(timer);
		room.quiz?.stop();
		rooms.delete(room.state.pin);
		notify({ type: "closed", pin: room.state.pin, hostAccountId: hostOf(room)?.account?.id ?? null });
	};

	const removePlayer = (room: Room, playerId: string) => {
		const player = room.state.players.find((p) => p.id === playerId);
		if (!player) return;
		clearTimeout(room.leaving.get(playerId));
		room.leaving.delete(playerId);
		if (player.role === "host") {
			closeRoom(room, "The host ended the party.");
			return;
		}
		room.state.players = room.state.players.filter((p) => p.id !== playerId);
		if (room.state.lineup) room.state.lineup.singers = room.state.lineup.singers.filter((id) => id !== playerId);
		room.tokens.delete(playerId);
		const socketId = room.sockets.get(playerId);
		room.sockets.delete(playerId);
		if (socketId) io.sockets.sockets.get(socketId)?.leave(room.state.pin);
		broadcast(room);
	};

	io.on("connection", (socket: LobbySocket) => {
		let room: Room | undefined;
		let player: Player | undefined;

		/** Ties this socket to a player, replacing any older connection of theirs. */
		const attach = (target: Room, who: Player): JoinResult => {
			const previous = target.sockets.get(who.id);
			if (previous && previous !== socket.id) io.sockets.sockets.get(previous)?.disconnect(true);
			room = target;
			player = who;
			who.connected = true;
			target.sockets.set(who.id, socket.id);
			clearTimeout(target.leaving.get(who.id));
			target.leaving.delete(who.id);
			void socket.join(target.state.pin);
			const session: Session = { pin: target.state.pin, playerId: who.id, token: target.tokens.get(who.id)! };
			broadcast(target);
			return { ok: true, state: target.state, session };
		};

		const addPlayer = (target: Room, name: string, role: Player["role"]) => {
			const who: Player = { id: randomUUID(), name, color: nextColor(target), role, connected: true };
			target.state.players.push(who);
			target.tokens.set(who.id, randomBytes(18).toString("base64url"));
			// Joining before the song starts: you're singing it too (last), unless you opt out.
			if (role === "singer" && canChangeLineup(target)) target.state.lineup!.singers.push(who.id);
			return attach(target, who);
		};

		const isHost = () => player?.role === "host";
		const hostSocket = () => {
			const host = room?.state.players.find((p) => p.role === "host");
			return host && room?.sockets.get(host.id);
		};

		socket.on("time:ping", (ack) => {
			if (typeof ack === "function") ack(Date.now());
		});

		socket.on("room:create", (options, ack) => {
			if (room) socket.emit("room:closed", "You left the previous party.");
			const mode = options?.mode === "solo" ? "solo" : "group";
			const pin = newPin();
			const created: Room = {
				state: {
					pin,
					name: cleanName(options?.name, `Party ${pin.slice(-3)}`),
					mode,
					// One singer has no one to compete with.
					versus: mode === "group",
					players: [],
					queue: [],
					current: null,
					playback: null,
					lineup: null,
					audio: { ...DEFAULT_AUDIO },
					guestLimit: FREE_GUESTS,
					online: options?.online === true,
					highlights: false,
					clipCount: 0,
					results: [],
					quiz: null,
					lyricsNudgeMs: 0,
					hostOutputMs: DEFAULT_HOST_OUTPUT_MS,
				},
				tokens: new Map(),
				sockets: new Map(),
				leaving: new Map(),
			};
			rooms.set(pin, created);
			ack(addPlayer(created, "Host", "host"));
		});

		socket.on("room:join", (options, ack) => {
			const target = rooms.get(String(options?.pin ?? "").trim());
			if (!target) {
				ack({ ok: false, code: "not-found", error: "There's no party with that PIN. Check the code on the big screen." });
				return;
			}
			const name = cleanName(options?.name, `Singer ${guestCount(target) + 1}`);
			if (guestCount(target) >= guestLimit(target)) {
				// The phone offers Premium; the host hears someone was turned away.
				ack({ ok: false, code: "full", error: `This party is full (${guestLimit(target)} guests).` });
				const host = target.state.players.find((p) => p.role === "host");
				const hostSocket = host && target.sockets.get(host.id);
				if (hostSocket) io.to(hostSocket).emit("room:full", name);
				return;
			}
			// A second singer turns a Solo party into a Group one.
			if (target.state.mode === "solo" && guestCount(target) >= 1) target.state.mode = "group";
			ack(addPlayer(target, name, "singer"));
		});

		socket.on("room:resume", (session, ack) => {
			const target = rooms.get(String(session?.pin ?? ""));
			const who = target?.state.players.find((p) => p.id === session?.playerId);
			if (!target || !who || target.tokens.get(who.id) !== session?.token) {
				ack({ ok: false, code: "ended", error: "That party has ended." });
				return;
			}
			ack(attach(target, who));
		});

		socket.on("room:leave", () => {
			if (room && player) removePlayer(room, player.id);
			room = undefined;
			player = undefined;
		});

		socket.on("room:settings", (settings) => {
			if (!room || !isHost()) return;
			if (settings?.name !== undefined) room.state.name = cleanName(settings.name, room.state.name);
			if (typeof settings?.versus === "boolean") room.state.versus = settings.versus;
			if (typeof settings?.highlights === "boolean") room.state.highlights = settings.highlights;
			const outputMs = Number(settings?.hostOutputMs);
			if (settings?.hostOutputMs !== undefined && Number.isFinite(outputMs))
				room.state.hostOutputMs = Math.round(Math.min(HOST_OUTPUT_LIMIT_MS, Math.max(0, outputMs)));
			broadcast(room);
			const hostAccountId = player?.account?.id;
			if (hostAccountId) notify({ type: "party", pin: room.state.pin, hostAccountId });
		});

		socket.on("room:kick", (playerId) => {
			if (!room || !isHost() || playerId === player?.id) return;
			const socketId = room.sockets.get(playerId);
			if (socketId) io.to(socketId).emit("room:closed", "The host removed you from the party.");
			removePlayer(room, playerId);
		});

		socket.on("room:end", () => {
			if (room && isHost()) closeRoom(room, "The host ended the party.");
			room = undefined;
			player = undefined;
		});

		// Everyone can manage the queue, not just the host.
		socket.on("queue:add", (song) => {
			if (!room || !player || typeof song?.songId !== "string") return;
			room.state.queue.push({
				id: randomUUID(),
				songId: song.songId,
				title: String(song.title ?? "Untitled"),
				artist: String(song.artist ?? ""),
				cover: song.cover === true,
				addedBy: player.id,
			});
			void warmSongFiles(song.songId).catch((err) => console.error("[songs] Couldn't warm files:", err));
			// Nothing on stage yet: this song goes straight up (after the quiz, if one's on).
			if (!room.state.current && !room.quiz) advance(room.state);
			broadcast(room);
		});

		socket.on("queue:remove", (queueItemId) => {
			if (!room) return;
			room.state.queue = room.state.queue.filter((item) => item.id !== queueItemId);
			broadcast(room);
		});

		socket.on("queue:move", (queueItemId, toIndex) => {
			if (!room) return;
			const queue = room.state.queue;
			const from = queue.findIndex((item) => item.id === queueItemId);
			if (from === -1 || !Number.isInteger(toIndex)) return;
			const [item] = queue.splice(from, 1);
			queue.splice(Math.max(0, Math.min(queue.length, toIndex)), 0, item);
			broadcast(room);
		});

		socket.on("queue:skip", () => {
			if (!room || room.quiz) return;
			advance(room.state);
			broadcast(room);
		});

		socket.on("queue:stop", () => {
			if (!room || room.quiz) return;
			stopCurrent(room.state);
			broadcast(room);
		});

		socket.on("lineup:toggle", (playerId) => {
			if (!room || !canChangeLineup(room)) return;
			const target = room.state.players.find((p) => p.id === playerId && p.role === "singer");
			if (!target) return;
			const lineup = room.state.lineup!;
			// Picked again: they go last.
			lineup.singers = lineup.singers.includes(target.id)
				? lineup.singers.filter((id) => id !== target.id)
				: [...lineup.singers, target.id];
			broadcast(room);
		});

		socket.on("audio:settings", (settings) => {
			if (!room || !settings) return;
			const status = room.state.playback?.status;
			// Changing the key or speed mid-song would throw everyone's score off.
			const songOn = status === "playing" || status === "paused";
			for (const key of Object.keys(AUDIO_RANGE) as (keyof typeof AUDIO_RANGE)[]) {
				const value = Number(settings[key]);
				if (settings[key] === undefined || !Number.isFinite(value) || (songOn && key !== "volume")) continue;
				// Online, the host sets the party's volume; each phone sets its own on top.
				if (key === "volume" && room.state.online && !isHost()) continue;
				const { min, max, step } = AUDIO_RANGE[key];
				// toFixed drops float noise like 0.8500000001.
				room.state.audio[key] = Math.min(max, Math.max(min, Number((Math.round(value / step) * step).toFixed(4))));
			}
			broadcast(room);
		});

		socket.on("lineup:shuffle", () => {
			if (!room || !canChangeLineup(room)) return;
			const lineup = room.state.lineup!;
			if (lineup.singers.length < 2) return;
			// Always a different order, so the button visibly does something.
			let order = lineup.singers;
			while (order.join() === lineup.singers.join()) order = shuffled(lineup.singers);
			lineup.singers = order;
			broadcast(room);
		});

		socket.on("lyrics:nudge", (deltaMs) => {
			if (!room?.state.current || !Number.isFinite(deltaMs)) return;
			room.state.lyricsNudgeMs = nudgeLyrics(room.state.lyricsNudgeMs ?? 0, Number(deltaMs));
			broadcast(room);
		});

		socket.on("playback:seek", (ms) => {
			const host = hostSocket();
			if (host && Number.isFinite(ms)) io.to(host).emit("playback:seek", Number(ms));
		});

		socket.on("playback:command", (command) => {
			const host = hostSocket();
			if (host && ["play", "pause", "restart"].includes(command)) io.to(host).emit("playback:command", command);
		});

		socket.on("playback:report", (playback) => {
			if (!room || !isHost() || !room.state.current) return;
			const attempt = Number(playback.attempt) || 0;
			// The song was restarted: the scores from the last go don't count any more.
			if (attempt > (room.state.playback?.attempt ?? 0)) {
				const currentId = room.state.current.id;
				room.state.results = room.state.results.filter((r) => r.queueItemId !== currentId);
			}
			room.state.playback = {
				status: playback.status,
				positionMs: Number(playback.positionMs) || 0,
				// The host's server-clock time, so the trip here doesn't make phones run late.
				at: stampAt(Number(playback.at), Date.now()),
				rate: Number(playback.rate) || 1,
				durationMs: Number.isFinite(playback.durationMs) ? Number(playback.durationMs) : null,
				attempt,
				skipped: cleanSkips(playback.skipped),
			};
			broadcast(room);
		});

		socket.on("reaction:send", (emoji) => {
			if (!room || !player || !REACTIONS.includes(emoji)) return;
			io.volatile.to(room.state.pin).emit("reaction", { playerId: player.id, emoji });
		});

		socket.on("singer:update", (update) => {
			if (!room || !player) return;
			const cleaned = cleanSingerUpdate(update, player.id);
			if (cleaned) socket.volatile.to(room.state.pin).emit("singer:update", cleaned);
		});

		socket.on("singer:final", (result) => {
			const current = room?.state.current;
			if (!room || !player || !current || result?.queueItemId !== current.id) return;
			let songResult = room.state.results.find((r) => r.queueItemId === current.id);
			if (!songResult) {
				songResult = { queueItemId: current.id, songId: current.songId, title: current.title, artist: current.artist, scores: [] };
				room.state.results.push(songResult);
			}
			songResult.scores = songResult.scores.filter((s) => s.playerId !== player!.id);
			songResult.scores.push({
				playerId: player.id,
				score: Math.max(0, Math.min(100, Math.round(Number(result.score) || 0))),
				sang: Boolean(result.sang),
			});
			if (player.account && result.sang) saveScore(room, player.account.id, songResult, player.id);
			broadcast(room);
		});

		socket.on("quiz:start", async (options, ack) => {
			const reply = typeof ack === "function" ? ack : () => {};
			if (!room || !isHost()) return reply({ ok: false, error: "Only the host can start Guess the Song." });
			if (room.quiz) return reply({ ok: false, error: "Guess the Song is already on." });
			const target = room;
			const singers = () => target.state.players.filter((p) => p.role === "singer" && p.connected).map((p) => p.id);
			if (!singers().length) return reply({ ok: false, error: "Someone needs to join to play." });
			const rounds = QUIZ_ROUNDS.includes(options?.rounds as never) ? options.rounds : QUIZ_ROUNDS[0];
			const songs = await pickQuizSongs(rounds).catch(() => []);
			if (!songs.length) return reply({ ok: false, error: "There are no songs with lyrics to play with." });
			// Another start got in while the songs were picked.
			if (target.quiz || rooms.get(target.state.pin) !== target) return reply({ ok: false, error: "Guess the Song is already on." });
			// The song on stage waits.
			const host = hostSocket();
			if (host && target.state.playback?.status === "playing") io.to(host).emit("playback:command", "pause");
			const game = new QuizGame(songs, singers, () => {
				target.state.quiz = game.state;
				broadcast(target);
			});
			target.quiz = game;
			target.state.quiz = game.state;
			broadcast(target);
			reply({ ok: true });
		});

		socket.on("quiz:stop", () => {
			if (!room?.quiz || !isHost()) return;
			room.quiz.stop();
			room.quiz = undefined;
			room.state.quiz = null;
			// Songs queued during the quiz.
			if (!room.state.current) advance(room.state);
			broadcast(room);
		});

		socket.on("quiz:buzz", () => {
			if (room?.quiz && player && room.quiz.buzz(player.id)) {
				room.state.quiz = room.quiz.state;
				broadcast(room);
			}
		});

		socket.on("quiz:answer", (text) => {
			if (room?.quiz && player && room.quiz.answer(player.id, String(text ?? ""))) {
				room.state.quiz = room.quiz.state;
				broadcast(room);
			}
		});

		socket.on("quiz:ask-host", () => {
			if (room?.quiz && player && room.quiz.askHost(player.id)) {
				room.state.quiz = room.quiz.state;
				broadcast(room);
			}
		});

		socket.on("quiz:peek", (ack) => {
			if (typeof ack !== "function") return;
			ack(room?.quiz && isHost() ? room.quiz.judging : null);
		});

		socket.on("quiz:judge", (correct) => {
			if (room?.quiz && isHost() && room.quiz.judge(correct === true)) {
				room.state.quiz = room.quiz.state;
				broadcast(room);
			}
		});

		socket.on("disconnect", () => {
			if (!room || !player) return;
			// A newer connection already took over this player.
			if (room.sockets.get(player.id) !== socket.id) return;
			const target = room;
			const who = player;
			target.sockets.delete(who.id);
			who.connected = false;
			const grace = who.role === "host" ? HOST_GRACE_MS : GUEST_GRACE_MS;
			target.leaving.set(
				who.id,
				setTimeout(() => {
					if (rooms.get(target.state.pin) === target) removePlayer(target, who.id);
				}, grace),
			);
			broadcast(target);
		});
	});
}
