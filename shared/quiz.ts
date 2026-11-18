// Guess the Song: the host plays a song's instrumental, players buzz in and sing or say its lyrics.
import type { SongLanguage } from "./language.ts";
import { wordSimilarity, wordsOf } from "./words.ts";

export const QUIZ_ROUNDS = [5, 10, 15] as const;
/** The clip grows each time it's played: 5, 10, then 15 seconds. */
export const CLIP_MS = [5000, 10_000, 15_000] as const;
/** Points for guessing during each clip. */
export const QUIZ_POINTS = [100, 70, 40] as const;
/** Time to load the clip (and show the round) before it plays. */
export const CLIP_LEAD_MS = 2000;
/** Buzzing stays open this long after a clip ends, before the longer one. */
export const CLIP_GAP_MS = 3000;
export const ANSWER_MS = 8000;
/** When the host judges by ear (the phone can't listen): time to sing and for the host to decide. */
export const JUDGE_MS = 15_000;
export const REVEAL_MS = 5000;
/** Consecutive words that have to match the lyrics. */
export const ANSWER_WORDS = 4;

export type QuizPhase = "clip" | "answering" | "reveal" | "done";

export interface QuizState {
	round: number;
	rounds: number;
	phase: QuizPhase;
	/** Which clip length is playing (0 to 2). */
	stage: number;
	/** The instrumental from `startMs`, playing for `lengthMs` from server time `at`. */
	clip: { songId: string; startMs: number; lengthMs: number; at: number };
	/** For the phone's speech recognition. */
	language: SongLanguage;
	/** Who buzzed, and when (server time) their answer is due. `judge`: the host decides, by ear. */
	buzz: { playerId: string; until: number; judge: boolean } | null;
	/** Answered wrong this round, so can't buzz again until the next song. */
	lockedOut: string[];
	/** `judged`: the host decided, so there's no text. */
	lastAnswer: { playerId: string; text: string; correct: boolean; judged?: boolean } | null;
	reveal: { songId: string; title: string; artist: string; cover: boolean; winner: string | null; points: number } | null;
	/** Server time the next round starts, during the reveal. */
	nextAt: number | null;
	/** Player id → points. Not saved anywhere. */
	scores: Record<string, number>;
}

const SAME_WORD = 0.7;

/** Correct when ANSWER_WORDS words in a row match words in a row anywhere in the lyrics. */
export function isCorrectAnswer(answer: string, lyrics: string[]) {
	const said = wordsOf(answer);
	const sung = wordsOf(lyrics.join(" "));
	for (let i = 0; i + ANSWER_WORDS <= said.length; i++) {
		for (let j = 0; j + ANSWER_WORDS <= sung.length; j++) {
			let run = 0;
			while (run < ANSWER_WORDS && wordSimilarity(said[i + run], sung[j + run]) >= SAME_WORD) run++;
			if (run === ANSWER_WORDS) return true;
		}
	}
	return false;
}
