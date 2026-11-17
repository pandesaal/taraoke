// Compares the singer's live pitch (features/pitch) with the notes of the
// original vocals (referenceNotes.ts), frame by frame. The final score is
// shown at the end of the song.
import { frequencyToMidi } from "../pitch/notes";
import type { Note } from "./referenceNotes";

export interface PitchFrame {
	/** Song time the pitch was sung at, with mic and speaker latency already taken off. */
	timeMs: number;
	frequency: number | null;
}

// Singers come in a little early or late; a frame counts towards any note this close.
const TIMING_TOLERANCE_MS = 300;
// Within a semitone and a half of the note is a full hit, fading to nothing at
// MISS_SEMITONES. Forgiving like a karaoke machine: reference notes are rounded,
// and voices waver.
export const HIT_SEMITONES = 1.5;
const MISS_SEMITONES = 2.5;
// A note is full once this much of it is sung in tune. Nobody holds a note from
// its very first to its very last millisecond (breaths, consonants, onsets).
const FULL_NOTE_RATIO = 0.6;
// Frames further apart than this (e.g. after a pause) only count for this long.
const MAX_FRAME_MS = 100;
// A note counts as "hit" once this much of it was sung in tune.
const NOTE_HIT_RATIO = 0.4;
// Karaoke machines are generous: the shown score is the fraction of the song sung
// in tune raised to this power, which lifts middling performances (half the song
// in tune shows as 59) while a perfect one stays 100.
const SCORE_CURVE = 0.75;

/**
 * Distance in semitones from `midi` to `target`, ignoring octaves: anyone may
 * sing an octave up or down, as on a karaoke machine.
 */
export function pitchDistance(midi: number, target: number) {
	const diff = (((midi - target) % 12) + 12) % 12;
	return Math.min(diff, 12 - diff);
}

/** 1 for in tune, falling to 0 at MISS_SEMITONES away. */
function pitchCredit(midi: number, target: number) {
	const distance = pitchDistance(midi, target);
	if (distance <= HIT_SEMITONES) return 1;
	return Math.max(0, 1 - (distance - HIT_SEMITONES) / (MISS_SEMITONES - HIT_SEMITONES));
}

export interface ScoreResult {
	/** Whole number from 0 to 100. */
	score: number;
	notesHit: number;
	totalNotes: number;
}

export interface Scorer {
	/** Feed every pitch frame while the song plays, in time order. */
	addFrame(frame: PitchFrame): void;
	/** Fraction (0 to 1) of note `index` sung in tune so far, for drawing. */
	noteProgress(index: number): number;
	/** Whether note `index` counts towards this score (in a party, only your own parts do). */
	scored(index: number): boolean;
	result(): ScoreResult;
	/** Score over only the notes that have started by `timeMs`, for a live score mid-song. */
	resultUntil(timeMs: number): ScoreResult;
	reset(): void;
}

/** First note index whose end is after `timeMs` (notes are sorted and don't overlap). */
export function firstNoteEndingAfter(notes: Note[], timeMs: number) {
	let low = 0;
	let high = notes.length;
	while (low < high) {
		const mid = (low + high) >> 1;
		if (notes[mid].endMs <= timeMs) low = mid + 1;
		else high = mid;
	}
	return low;
}

/**
 * Scores singing against `notes`. With `scored`, only the notes it marks count:
 * the rest are neither credited nor held against the singer.
 */
export function createScorer(notes: Note[], scored?: readonly boolean[]): Scorer {
	const sungMs = new Float64Array(notes.length);
	const counts = (i: number) => !scored || scored[i] === true;
	const duration = (i: number) => (counts(i) ? notes[i].endMs - notes[i].startMs : 0);
	const totalMs = notes.reduce((sum, _, i) => sum + duration(i), 0);
	let lastTimeMs: number | null = null;

	const progress = (i: number) => (counts(i) ? Math.min(1, sungMs[i] / (duration(i) * FULL_NOTE_RATIO)) : 0);

	/** Score over the first `count` notes, out of `outOfMs` of singing. */
	const resultOf = (count: number, outOfMs: number): ScoreResult => {
		let matchedMs = 0;
		let notesHit = 0;
		let totalNotes = 0;
		for (let i = 0; i < count; i++) {
			if (!counts(i)) continue;
			totalNotes++;
			matchedMs += progress(i) * duration(i);
			if (progress(i) >= NOTE_HIT_RATIO) notesHit++;
		}
		return {
			score: outOfMs > 0 ? Math.round(100 * Math.min(1, matchedMs / outOfMs) ** SCORE_CURVE) : 0,
			notesHit,
			totalNotes,
		};
	};

	return {
		addFrame({ timeMs, frequency }) {
			const elapsed = lastTimeMs === null ? 0 : Math.min(Math.max(timeMs - lastTimeMs, 0), MAX_FRAME_MS);
			lastTimeMs = timeMs;
			if (frequency === null || elapsed === 0) return;

			const sungAt = timeMs;
			const midi = frequencyToMidi(frequency);
			// Credit the best matching note within the timing tolerance.
			let best = -1;
			let bestCredit = 0;
			for (let i = firstNoteEndingAfter(notes, sungAt - TIMING_TOLERANCE_MS); i < notes.length; i++) {
				if (notes[i].startMs > sungAt + TIMING_TOLERANCE_MS) break;
				if (!counts(i)) continue;
				const credit = pitchCredit(midi, notes[i].midi);
				// Prefer notes that still have room, so one note can't soak up all the credit.
				if (credit > bestCredit || (credit === bestCredit && best >= 0 && progress(best) >= 1)) {
					best = i;
					bestCredit = credit;
				}
			}
			if (best >= 0) sungMs[best] += bestCredit * elapsed;
		},
		noteProgress: progress,
		scored: counts,
		result() {
			return resultOf(notes.length, totalMs);
		},
		resultUntil(timeMs) {
			const count = firstNoteEndingAfter(notes, timeMs);
			// Notes already under way count for the part that's been sung.
			let started = count;
			let startedMs = 0;
			for (let i = 0; i < count; i++) startedMs += duration(i);
			for (; started < notes.length && notes[started].startMs < timeMs; started++) {
				if (counts(started)) startedMs += Math.min(duration(started), timeMs - notes[started].startMs);
			}
			return resultOf(started, startedMs);
		},
		reset() {
			sungMs.fill(0);
			lastTimeMs = null;
		},
	};
}

/** Scores a whole recorded performance at once. */
export function scorePerformance(singer: PitchFrame[], notes: Note[]): ScoreResult {
	const scorer = createScorer(notes);
	for (const frame of singer) scorer.addFrame(frame);
	return scorer.result();
}

export function scoreRank(score: number) {
	if (score >= 95) return "Superstar!";
	if (score >= 85) return "Amazing!";
	if (score >= 70) return "Great job!";
	if (score >= 50) return "Nice try!";
	return "Keep practicing!";
}
