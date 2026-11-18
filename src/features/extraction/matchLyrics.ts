// Fits known lyric lines to the words Whisper heard sung.
import { formatLrcTime, type TimedWord } from "../../../shared/lrc";
import { normalizeWord, wordSimilarity, wordsOf } from "../../../shared/words";

/** What matching changed, to show the reviewer. */
export interface LyricsChanges {
	/** Lyric lines that weren't found in the singing. */
	dropped: string[];
	/** Lines sung again after their first time, with when (seconds). */
	repeated: { time: number; text: string }[];
}

export interface MatchedLyrics {
	lrc: string;
	changes: LyricsChanges;
	/** Fraction of the sung words that belong to a matched line. */
	coverage: number;
}

// Two words count as the same when this similar (misheard words are common in singing).
const SAME_WORD = 0.6;
// Costs inside one line's match.
const SKIPPED_SUNG_WORD = 0.2;
const MISSING_LINE_WORD = 0.4;
// Costs and bonuses between lines.
const NEXT_LINE_BONUS = 0.5;
const SKIPPED_LINE_COST = 0.3;
const MAX_SKIP_COST = 2;
const REPEAT_COST = 1;
// A line needs at least half its words (and 2) found to count; short words count half.
const MIN_LINE_SHARE = 0.5;
const SHORT_WORD = 2;
const SHORT_WORD_WEIGHT = 0.5;
// Too little matched: the lyrics are probably for another song or version.
const MIN_LINES_USED = 0.4;
const MIN_COVERAGE = 0.35;
// Faster than this is Whisper looping, not singing.
const MIN_SECONDS_PER_WORD = 0.2;
// LRC breaks, as in shared/lrc.ts.
const BREAK_SECONDS = 4;
const LINE_HOLD_SECONDS = 1;
// A timed line not found in the singing is only left out when Whisper heard
// this many other words over it and few of the line's own.
const MIN_HEARD_AGAINST = 3;
const MIN_HEARD_SHARE = 0.25;
// Looser than SAME_WORD: only asks if a heard word could be the lyric's.
const LIKE_WORD = 0.4;
const MIN_LINE_SECONDS = 3;
const MAX_LINE_SECONDS = 8;
// Only lines matched this fully place the lines Whisper missed.
const ANCHOR_SHARE = 0.6;

const similarity = (a: string, b: string) => {
	const score = wordSimilarity(a, b);
	return score >= SAME_WORD ? score : 0;
};

const wordWeight = (word: string) => (word.length <= SHORT_WORD ? SHORT_WORD_WEIGHT : 1);

interface Window {
	line: number;
	start: number;
	/** One past the last sung word. */
	end: number;
	score: number;
	/** Share of the line's words found. */
	share: number;
}

/** The best match of `line` starting at sung word `start`, if it's good enough. */
function matchAt(line: string[], index: number, sung: string[], times: number[], start: number): Window | null {
	const maxEnd = Math.min(sung.length, start + Math.ceil(line.length * 1.5) + 2);
	const width = maxEnd - start;
	// best[i][k]: score of matching the first i line words within the first k sung words.
	const best = Array.from({ length: line.length + 1 }, () => new Float64Array(width + 1));
	const found = Array.from({ length: line.length + 1 }, () => new Float32Array(width + 1));
	for (let i = 1; i <= line.length; i++) best[i][0] = best[i - 1][0] - MISSING_LINE_WORD;
	for (let k = 1; k <= width; k++) best[0][k] = best[0][k - 1] - SKIPPED_SUNG_WORD;
	for (let i = 1; i <= line.length; i++) {
		for (let k = 1; k <= width; k++) {
			const same = similarity(line[i - 1], sung[start + k - 1]);
			const options: [number, number][] = [
				[best[i - 1][k] - MISSING_LINE_WORD, found[i - 1][k]],
				[best[i][k - 1] - SKIPPED_SUNG_WORD, found[i][k - 1]],
			];
			if (same > 0) options.push([best[i - 1][k - 1] + same, found[i - 1][k - 1] + wordWeight(line[i - 1])]);
			const [score, count] = options.reduce((a, b) => (b[0] > a[0] ? b : a));
			best[i][k] = score;
			found[i][k] = count;
		}
	}
	// The match has to start right here, with one of the line's first words.
	if (line.slice(0, 3).every((word) => similarity(word, sung[start]) === 0)) return null;
	const weight = line.reduce((sum, word) => sum + wordWeight(word), 0);
	let window: Window | null = null;
	const needed = Math.max(Math.min(2, line.length), Math.ceil(line.length * MIN_LINE_SHARE));
	for (let k = 1; k <= width; k++) {
		if (found[line.length][k] < needed) continue;
		if (times[start + k - 1] - times[start] < MIN_SECONDS_PER_WORD * (k - 1)) continue;
		if (!window || best[line.length][k] > window.score)
			window = { line: index, start, end: start + k, score: best[line.length][k], share: found[line.length][k] / weight };
	}
	return window && window.score > 0 ? window : null;
}

const orderScore = (previous: number, next: number) => {
	if (next === previous + 1) return NEXT_LINE_BONUS;
	if (next > previous) return -Math.min(MAX_SKIP_COST, SKIPPED_LINE_COST * (next - previous - 1));
	return -REPEAT_COST;
};

/**
 * Lyric lines matched to sung words. Null when they don't fit well enough.
 * With `times` (the lyrics' own, in seconds), a line Whisper didn't hear is kept
 * where the nearest matched line puts it, unless Whisper heard other words there.
 */
export function matchLyrics(lyricLines: string[], words: TimedWord[], times?: number[]): MatchedLyrics | null {
	const lines = lyricLines
		.map((text, i) => ({ text: text.trim(), tokens: wordsOf(text), time: times?.[i] }))
		.filter((l) => l.tokens.length);
	const sung = words.map((w) => normalizeWord(w.text));
	const starts = words.map((w) => w.start);
	if (!lines.length || !sung.length) return null;

	const windowsAt: Window[][] = sung.map((_, start) =>
		lines.flatMap((line, index) => matchAt(line.tokens, index, sung, starts, start) ?? []),
	);

	// best[p][j + 1]: best score after p sung words, with line j matched last.
	const best = Array.from({ length: sung.length + 1 }, () => new Float64Array(lines.length + 1).fill(-Infinity));
	const from = Array.from({ length: sung.length + 1 }, () => new Array<[number, number, Window | null] | null>(lines.length + 1).fill(null));
	best[0][0] = 0;
	for (let p = 0; p < sung.length; p++) {
		for (let j = 0; j <= lines.length; j++) {
			const here = best[p][j];
			if (here === -Infinity) continue;
			// Sung word not part of any line (an ad-lib, or misheard).
			if (here > best[p + 1][j]) {
				best[p + 1][j] = here;
				from[p + 1][j] = [p, j, null];
			}
			for (const window of windowsAt[p]) {
				const score = here + window.score + orderScore(j - 1, window.line);
				if (score > best[window.end][window.line + 1]) {
					best[window.end][window.line + 1] = score;
					from[window.end][window.line + 1] = [p, j, window];
				}
			}
		}
	}

	let state = { p: sung.length, j: 0 };
	for (let j = 0; j <= lines.length; j++) if (best[sung.length][j] > best[sung.length][state.j]) state = { p: sung.length, j };
	const matched: Window[] = [];
	while (state.p > 0) {
		const step = from[state.p][state.j];
		if (!step) break;
		if (step[2]) matched.unshift(step[2]);
		state = { p: step[0], j: step[1] };
	}

	const used = new Set(matched.map((w) => w.line));
	const coverage = matched.reduce((sum, w) => sum + w.end - w.start, 0) / sung.length;
	if (used.size < lines.length * MIN_LINES_USED || coverage < MIN_COVERAGE) return null;

	// Repeats are kept only where they don't cover a line that is kept in place.
	const firstTimes = new Set<Window>();
	const repeats = new Set<Window>();
	for (const window of matched) {
		if ([...firstTimes].some((w) => w.line === window.line)) repeats.add(window);
		else firstTimes.add(window);
	}
	// Matched lines in both lyric and sung order, to place the others by.
	const anchors: Window[] = [];
	for (const w of [...firstTimes].sort((a, b) => a.line - b.line)) {
		if (w.share < ANCHOR_SHARE) continue;
		if (!anchors.length || w.start > anchors[anchors.length - 1].start) anchors.push(w);
	}
	const sungAt = (w: Window) => words[w.start].start;
	// Typical time from one line to the next, for lines without times of their own.
	const steps = anchors.slice(1).map((w, i) => (sungAt(w) - sungAt(anchors[i])) / (w.line - anchors[i].line));
	const step = steps.sort((a, b) => a - b)[Math.floor(steps.length / 2)] ?? MIN_LINE_SECONDS;
	/** Where line `i` goes going by the matched lines around it, if anywhere. */
	const place = (i: number): { time: number; length: number } | null => {
		const line = lines[i];
		const before = anchors.findLast((w) => w.line < i);
		const after = anchors.find((w) => w.line > i);
		if (line.time === undefined) {
			// Spread evenly between the neighbours, or a typical line apart at either end.
			const from = before ? words[before.end - 1].start : sungAt(after!) - step * (after!.line - i + 1);
			const slot = before && after ? (sungAt(after) - from) / (after.line - before.line) : step;
			const time = from + slot * (i - (before?.line ?? i - 1));
			if (time < 0 || slot < 1 || slot > MAX_LINE_SECONDS) return null;
			return { time, length: Math.max(MIN_LINE_SECONDS, slot) };
		}
		const nextTime = lines[i + 1]?.time;
		const gap = nextTime !== undefined && nextTime > line.time ? nextTime - line.time : MAX_LINE_SECONDS;
		const length = Math.min(MAX_LINE_SECONDS, Math.max(MIN_LINE_SECONDS, gap));
		for (const anchor of [before, after]) {
			if (!anchor) continue;
			const time = line.time + sungAt(anchor) - lines[anchor.line].time!;
			// Past a neighbour: that part was cut from this version.
			if (time < 0 || (before && time <= sungAt(before)) || (after && time >= sungAt(after))) continue;
			return { time, length };
		}
		return null;
	};
	const kept = lines.flatMap((line, i) => {
		const spot = !used.has(i) && anchors.length > 0 ? place(i) : null;
		return spot && notContradicted(line.tokens, spot.time, spot.time + spot.length, words, sung) ? [{ index: i, ...spot }] : [];
	});
	const inside = (time: number, w: Window) => time >= words[w.start].start - 0.5 && time <= words[w.end - 1].start;
	let placed = kept.filter((k) => ![...firstTimes].some((w) => inside(k.time, w)));
	// A repeat right where a kept line with the same words goes is that line, timed by Whisper.
	const lineOf = new Map<Window, number>();
	const sameText = (a: number, b: number) => lines[a].tokens.join(" ") === lines[b].tokens.join(" ");
	for (const w of repeats) {
		const twin = placed.find((k) => sameText(k.index, w.line) && Math.abs(k.time - sungAt(w)) <= k.length);
		if (!twin) continue;
		lineOf.set(w, twin.index);
		placed = placed.filter((k) => k !== twin);
	}
	const shown = matched.filter((w) => lineOf.has(w) || !repeats.has(w) || !placed.some((k) => inside(k.time, w)));

	interface Entry {
		start: number;
		end: number;
		line: number;
	}
	const entries: Entry[] = [
		...shown.map((w) => ({ start: words[w.start].start, end: words[w.end - 1].end, line: lineOf.get(w) ?? w.line })),
		...placed.map((k) => ({ start: k.time, end: k.time + Math.max(0, k.length - LINE_HOLD_SECONDS), line: k.index })),
	].sort((a, b) => a.start - b.start);

	const lrc: string[] = [];
	entries.forEach((entry, i) => {
		lrc.push(`[${formatLrcTime(entry.start)}]${lines[entry.line].text}`);
		const next = entries[i + 1];
		if (!next || next.start - entry.end > BREAK_SECONDS) lrc.push(`[${formatLrcTime(entry.end + LINE_HOLD_SECONDS)}]`);
	});
	const seen = new Set<number>();
	const repeated = entries.flatMap((entry) => {
		if (!seen.has(entry.line)) {
			seen.add(entry.line);
			return [];
		}
		return [{ time: entry.start, text: lines[entry.line].text }];
	});
	return {
		lrc: lrc.join("\n") + "\n",
		changes: { dropped: lines.filter((_, i) => !seen.has(i)).map((l) => l.text), repeated },
		coverage,
	};
}

/** False when Whisper heard enough words from `start` to `end`, and few of them are the line's. */
function notContradicted(tokens: string[], start: number, end: number, words: TimedWord[], sung: string[]) {
	const span = sung.filter((_, i) => words[i].start >= start - 0.5 && words[i].start < end);
	const heard = span.filter((word) => word.length > SHORT_WORD);
	if (heard.length < MIN_HEARD_AGAINST) return true;
	const own = tokens.filter((t) => t.length > SHORT_WORD);
	if (!own.length) return true;
	// Whisper often splits a word off a short one ("adored" as "a door").
	const joined = span.slice(1).flatMap((word, i) => (span[i].length <= SHORT_WORD ? [span[i] + word] : []));
	const pool = [...heard, ...joined];
	const found = own.filter((t) => pool.some((h) => wordSimilarity(t, h) >= LIKE_WORD)).length;
	return found / own.length >= MIN_HEARD_SHARE;
}

/** Pasted lyrics as lines: no section labels like [Chorus], no timestamps. */
export function pastedLines(text: string) {
	return text
		.split("\n")
		.map((line) => line.replace(/^(\[\d+:\d+(\.\d+)?\])+/, "").trim())
		.filter((line) => line && !/^[[(].*[\])]$/.test(line));
}
