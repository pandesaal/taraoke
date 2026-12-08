// Guess the Song rounds: clip timing, buzzes and answer checks.
import { guessLanguage, type SongLanguage } from "../shared/language.ts";
import {
	ANSWER_MS,
	CLIP_GAP_MS,
	JUDGE_MS,
	CLIP_LEAD_MS,
	CLIP_MS,
	isCorrectAnswer,
	QUIZ_POINTS,
	REVEAL_MS,
	type QuizState,
} from "../shared/quiz.ts";
import { hasCover } from "../shared/songs.ts";
import { parseLrcLines } from "../shared/words.ts";
import { SongModel } from "./songModel.ts";

export interface QuizSong {
	id: string;
	title: string;
	artist: string;
	cover: boolean;
	language: SongLanguage;
	/** Sung lines, with their times in seconds. */
	lines: { time: number; text: string }[];
}

// Too few lines to pick a clip from or check answers against.
const MIN_LINES = 4;
// Clips start a little before a line, so it's heard from the top.
const CLIP_BEFORE_LINE_MS = 500;

/** `count` random songs with a backing track and lyrics, no repeats. */
export async function pickQuizSongs(count: number): Promise<QuizSong[]> {
	const found = await SongModel.find(
		// The quiz plays only the backing track. Files are kept under `storage`; `files` only exists when sent.
		{ "storage.bgm": { $exists: true } },
		{ id: 1, title: 1, artist: 1, cover: 1, lrc: 1, language: 1 },
	).lean();
	const songs = found
		.map((song) => ({
			id: song.id,
			title: song.title,
			artist: song.artist,
			cover: hasCover(song),
			language: song.language ?? guessLanguage(song.lrc),
			lines: parseLrcLines(song.lrc).filter((line) => line.text),
		}))
		.filter((song) => song.lines.length >= MIN_LINES);
	for (let i = songs.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[songs[i], songs[j]] = [songs[j], songs[i]];
	}
	return songs.slice(0, count);
}

/** A random sung line to play the instrumental from, leaving room for the longest clip. */
function clipStart(song: QuizSong) {
	const last = song.lines[song.lines.length - 1].time;
	const options = song.lines.filter((line) => line.time <= last - CLIP_MS[CLIP_MS.length - 1] / 1000);
	const line = (options.length ? options : song.lines)[Math.floor(Math.random() * (options.length || song.lines.length))];
	return Math.max(0, Math.round(line.time * 1000 - CLIP_BEFORE_LINE_MS));
}

export class QuizGame {
	state: QuizState;
	private timer: NodeJS.Timeout | undefined;
	private songs: QuizSong[];
	/** Player ids who can buzz (connected singers). */
	private players: () => string[];
	private changed: () => void;

	constructor(songs: QuizSong[], players: () => string[], changed: () => void) {
		this.songs = songs;
		this.players = players;
		this.changed = changed;
		this.state = this.roundState(0, Object.fromEntries(players().map((id) => [id, 0])));
		this.playClip();
	}

	private get song() {
		return this.songs[this.state.round - 1];
	}

	private roundState(index: number, scores: Record<string, number>): QuizState {
		const song = this.songs[index];
		return {
			round: index + 1,
			rounds: this.songs.length,
			phase: "clip",
			stage: 0,
			clip: { songId: song.id, startMs: clipStart(song), lengthMs: CLIP_MS[0], at: 0 },
			language: song.language,
			buzz: null,
			lockedOut: [],
			lastAnswer: null,
			reveal: null,
			nextAt: null,
			scores,
		};
	}

	private after(ms: number, next: () => void) {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			next();
			this.changed();
		}, ms);
	}

	/** Plays the current stage's clip (again, after a wrong answer). */
	private playClip() {
		const { state } = this;
		state.phase = "clip";
		state.buzz = null;
		state.clip = { ...state.clip, lengthMs: CLIP_MS[state.stage], at: Date.now() + CLIP_LEAD_MS };
		this.after(CLIP_LEAD_MS + state.clip.lengthMs + CLIP_GAP_MS, () => {
			if (state.stage + 1 < CLIP_MS.length) {
				state.stage += 1;
				this.playClip();
			} else this.reveal(null);
		});
	}

	private reveal(winner: string | null) {
		const { state, song } = this;
		const points = winner ? QUIZ_POINTS[state.stage] : 0;
		if (winner) state.scores[winner] = (state.scores[winner] ?? 0) + points;
		state.phase = "reveal";
		state.buzz = null;
		state.reveal = { songId: song.id, title: song.title, artist: song.artist, cover: song.cover, winner, points };
		state.nextAt = Date.now() + REVEAL_MS;
		this.after(REVEAL_MS, () => {
			if (state.round < this.songs.length) {
				this.state = this.roundState(state.round, state.scores);
				this.playClip();
			} else {
				this.state.phase = "done";
				this.state.nextAt = null;
			}
		});
	}

	/** First buzz wins; true if it was taken. */
	buzz(playerId: string) {
		const { state } = this;
		if (state.phase !== "clip" || state.lockedOut.includes(playerId) || !this.players().includes(playerId)) return false;
		state.phase = "answering";
		state.buzz = { playerId, until: Date.now() + ANSWER_MS, judge: false };
		// No answer in time counts as a wrong one.
		this.after(ANSWER_MS, () => this.wrong(playerId, ""));
		return true;
	}

	/** What the buzzing player sang or said, as their phone heard it. */
	answer(playerId: string, text: string) {
		const { state } = this;
		if (state.phase !== "answering" || state.buzz?.playerId !== playerId) return false;
		const answer = text.slice(0, 300);
		const correct = isCorrectAnswer(
			answer,
			this.song.lines.map((line) => line.text),
		);
		state.lastAnswer = { playerId, text: answer, correct };
		if (correct) this.reveal(playerId);
		else this.wrong(playerId, answer);
		return true;
	}

	/** The buzzing player's phone can't listen: the host judges instead, with more time. */
	askHost(playerId: string) {
		const { buzz } = this.state;
		if (this.state.phase !== "answering" || buzz?.playerId !== playerId || buzz.judge) return false;
		buzz.judge = true;
		buzz.until = Date.now() + JUDGE_MS;
		this.after(JUDGE_MS, () => this.wrong(playerId, ""));
		return true;
	}

	/** The song being judged, for the host only. */
	get judging() {
		return this.state.buzz?.judge ? { title: this.song.title, artist: this.song.artist } : null;
	}

	judge(correct: boolean) {
		const { state } = this;
		if (state.phase !== "answering" || !state.buzz?.judge) return false;
		const { playerId } = state.buzz;
		if (correct) {
			state.lastAnswer = { playerId, text: "", correct, judged: true };
			this.reveal(playerId);
		} else this.wrong(playerId, "", true);
		return true;
	}

	/** Locks the player out for this song; the clip replays for the rest. */
	private wrong(playerId: string, text: string, judged = false) {
		const { state } = this;
		state.lastAnswer = { playerId, text, correct: false, ...(judged && { judged }) };
		state.lockedOut.push(playerId);
		if (this.players().every((id) => state.lockedOut.includes(id))) this.reveal(null);
		else this.playClip();
	}

	stop() {
		clearTimeout(this.timer);
	}
}
