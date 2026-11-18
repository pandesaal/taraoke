// Matches known lyric lines to the words actually sung (from Whisper), so the lyrics
// follow the recording: lines that aren't sung are dropped, repeated sections are
// added again, and each line starts when its words do.
import { formatLrcTime, type TimedWord } from "../../../shared/lrc";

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
// A line needs at least half its words (and 2) found to count.
const MIN_LINE_SHARE = 0.5;
// Too little matched: the lyrics are probably for another song or version.
const MIN_LINES_USED = 0.4;
const MIN_COVERAGE = 0.35;
// Whisper sometimes loops, stacking words on one timestamp; real singing is slower than this.
const MIN_SECONDS_PER_WORD = 0.2;
// LRC breaks, as in shared/lrc.ts.
const BREAK_SECONDS = 4;
const LINE_HOLD_SECONDS = 1;

const normalize = (text: string) =>
	text
		.normalize("NFD")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "");

const tokens = (line: string) => line.split(/\s+/).map(normalize).filter(Boolean);

function similarity(a: string, b: string) {
	if (a === b) return 1;
	// Short words have to match exactly.
	if (a.length <= 2 || b.length <= 2) return 0;
	const row = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		let diagonal = row[0];
		row[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const above = row[j];
			row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
			diagonal = above;
		}
	}
	const score = 1 - row[b.length] / Math.max(a.length, b.length);
	return score >= SAME_WORD ? score : 0;
}

interface Window {
	line: number;
	start: number;
	/** One past the last sung word. */
	end: number;
	score: number;
}

/** The best match of `line` starting at sung word `start`, if it's good enough. */
function matchAt(line: string[], index: number, sung: string[], times: number[], start: number): Window | null {
	const maxEnd = Math.min(sung.length, start + Math.ceil(line.length * 1.5) + 2);
	const width = maxEnd - start;
	// best[i][k]: score of matching the first i line words within the first k sung words.
	const best = Array.from({ length: line.length + 1 }, () => new Float64Array(width + 1));
	const found = Array.from({ length: line.length + 1 }, () => new Int16Array(width + 1));
	for (let i = 1; i <= line.length; i++) best[i][0] = best[i - 1][0] - MISSING_LINE_WORD;
	for (let k = 1; k <= width; k++) best[0][k] = best[0][k - 1] - SKIPPED_SUNG_WORD;
	for (let i = 1; i <= line.length; i++) {
		for (let k = 1; k <= width; k++) {
			const same = similarity(line[i - 1], sung[start + k - 1]);
			const options: [number, number][] = [
				[best[i - 1][k] - MISSING_LINE_WORD, found[i - 1][k]],
				[best[i][k - 1] - SKIPPED_SUNG_WORD, found[i][k - 1]],
			];
			if (same > 0) options.push([best[i - 1][k - 1] + same, found[i - 1][k - 1] + 1]);
			const [score, count] = options.reduce((a, b) => (b[0] > a[0] ? b : a));
			best[i][k] = score;
			found[i][k] = count;
		}
	}
	// The match has to start right here, with the first sung word.
	if (similarity(line[0], sung[start]) === 0 && (line.length < 2 || similarity(line[1], sung[start]) === 0)) return null;
	let window: Window | null = null;
	const needed = Math.max(Math.min(2, line.length), Math.ceil(line.length * MIN_LINE_SHARE));
	for (let k = 1; k <= width; k++) {
		if (found[line.length][k] < needed) continue;
		if (times[start + k - 1] - times[start] < MIN_SECONDS_PER_WORD * (k - 1)) continue;
		if (!window || best[line.length][k] > window.score) window = { line: index, start, end: start + k, score: best[line.length][k] };
	}
	return window && window.score > 0 ? window : null;
}

const orderScore = (previous: number, next: number) => {
	if (next === previous + 1) return NEXT_LINE_BONUS;
	if (next > previous) return -Math.min(MAX_SKIP_COST, SKIPPED_LINE_COST * (next - previous - 1));
	return -REPEAT_COST;
};

/** Lyric lines (text only) matched to sung words. Null when they don't fit well enough. */
export function matchLyrics(lyricLines: string[], words: TimedWord[]): MatchedLyrics | null {
	const lines = lyricLines.map((text) => ({ text: text.trim(), tokens: tokens(text) })).filter((l) => l.tokens.length);
	const sung = words.map((w) => normalize(w.text));
	const times = words.map((w) => w.start);
	if (!lines.length || !sung.length) return null;

	const windowsAt: Window[][] = sung.map((_, start) =>
		lines.flatMap((line, index) => matchAt(line.tokens, index, sung, times, start) ?? []),
	);

	// best[p][j + 1]: best score with the first p sung words used and line j matched last (j = -1: none yet).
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

	const lrc: string[] = [];
	matched.forEach((window, i) => {
		const start = words[window.start].start;
		const end = words[window.end - 1].end;
		lrc.push(`[${formatLrcTime(start)}]${lines[window.line].text}`);
		const next = matched[i + 1];
		if (!next || words[next.start].start - end > BREAK_SECONDS) lrc.push(`[${formatLrcTime(end + LINE_HOLD_SECONDS)}]`);
	});
	const seen = new Set<number>();
	const repeated = matched.flatMap((window) => {
		if (!seen.has(window.line)) {
			seen.add(window.line);
			return [];
		}
		return [{ time: words[window.start].start, text: lines[window.line].text }];
	});
	return {
		lrc: lrc.join("\n") + "\n",
		changes: { dropped: lines.filter((_, i) => !used.has(i)).map((l) => l.text), repeated },
		coverage,
	};
}

/** Pasted lyrics as lines: no section labels like [Chorus], no timestamps. */
export function pastedLines(text: string) {
	return text
		.split("\n")
		.map((line) => line.replace(/^(\[\d+:\d+(\.\d+)?\])+/, "").trim())
		.filter((line) => line && !/^[[(].*[\])]$/.test(line));
}
