// Deals the verses to the lineup's singers in order; the chorus goes to everyone.
import type { Lineup } from "../../../shared/events";

/** A part sung by everyone (the chorus). */
export const ALL = "all";

/** Who sings a lyric line: a player id, ALL, or null for a line with nothing to sing. */
export type Part = string | null;

interface LyricLine {
	time: number;
	text: string;
}

// A pause this long between sung lines (an instrumental break) starts a new verse.
const VERSE_GAP_MS = 12_000;
// Longer stretches of lyrics are split into verses of up to this many lines, so one singer doesn't get half the song.
const MAX_VERSE_LINES = 4;
// How long the song's last line is taken to last.
const LAST_LINE_MS = 4000;

const isSung = (line: LyricLine) => /[\p{L}\p{N}]/u.test(line.text);
const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Lines this similar count as the same line, e.g. one cut short in the lyrics.
const ALIKE_MIN_CHARS = 12;
const ALIKE_MIN_SHARE = 0.8;

/** Whether two normalized lines are the same, or one is most of the other. */
function alike(a: string, b: string) {
	if (a === b) return true;
	const [short, long] = a.length < b.length ? [a, b] : [b, a];
	return short.length >= ALIKE_MIN_CHARS && short.length >= long.length * ALIKE_MIN_SHARE && long.includes(short);
}

/** Splits sung lines into verse/chorus runs at blank lines, long pauses and verse-chorus changes. */
function runs(lines: LyricLine[], chorusLine: (i: number) => boolean) {
	const all: { chorus: boolean; lines: number[] }[] = [];
	let current: { chorus: boolean; lines: number[] } | null = null;
	lines.forEach((line, i) => {
		if (!isSung(line)) {
			current = null;
			return;
		}
		const chorus = chorusLine(i);
		const previous = current?.lines[current.lines.length - 1];
		if (!current || current.chorus !== chorus || (previous !== undefined && line.time - lines[previous].time > VERSE_GAP_MS)) {
			current = { chorus, lines: [] };
			all.push(current);
		}
		current.lines.push(i);
	});
	return all;
}

/** Evenly sized verses of up to MAX_VERSE_LINES, e.g. 10 lines → 4 + 3 + 3 rather than 4 + 4 + 2. */
function verses(run: number[]): number[][] {
	const pieces = Math.ceil(run.length / MAX_VERSE_LINES);
	const size = Math.ceil(run.length / pieces);
	return Array.from({ length: pieces }, (_, k) => run.slice(k * size, (k + 1) * size)).filter((p) => p.length);
}

/** The song's verse and chorus runs. Lines that come back in the song (near enough) are the chorus. */
function songRuns(lines: LyricLine[]) {
	const texts = lines.map((line) => (isSung(line) ? normalize(line.text) : ""));
	const repeats = (i: number) => texts.some((other, j) => j !== i && other && alike(texts[i], other));
	return runs(lines, repeats);
}

/** When each chorus is sung, as [startMs, endMs] (the end is when the next line starts). */
export function chorusTimes(lines: LyricLine[]): [number, number][] {
	return songRuns(lines)
		.filter((run) => run.chorus)
		.map((run) => {
			const last = run.lines[run.lines.length - 1];
			return [lines[run.lines[0]].time, lines[last + 1]?.time ?? lines[last].time + LAST_LINE_MS];
		});
}

/** Who sings each lyric line, in the same order as `lines`. */
export function dealParts(lines: LyricLine[], lineup: Pick<Lineup, "singers">): Part[] {
	const parts: Part[] = lines.map((line) => (isSung(line) ? ALL : null));
	const order = lineup.singers;
	if (order.length === 0) return parts;

	const all = songRuns(lines);
	// A lone line between choruses (like a closing "Ligaya") belongs with them.
	const solo = all.filter(
		(run, k) => !run.chorus && !(run.lines.length === 1 && (all[k - 1]?.chorus || all[k + 1]?.chorus)),
	);
	// A song that's all chorus still gets split, or nobody would have a turn.
	const dealt = (solo.length ? solo : all).flatMap((run) => verses(run.lines));
	dealt.forEach((verse, k) => {
		for (const i of verse) parts[i] = order[k % order.length];
	});
	return parts;
}

/** The next change of singer (or the chorus) if it starts within `withinMs`, else null. */
export function nextTurn(
	lines: { time: number }[],
	parts: Part[],
	timeMs: number,
	withinMs = 5000,
): { part: string; inMs: number } | null {
	let current = -1;
	while (current + 1 < lines.length && lines[current + 1].time <= timeMs) current++;
	const now = parts[current] ?? null;
	for (let i = current + 1; i < lines.length; i++) {
		const part = parts[i];
		if (part === null || part === undefined || part === now) continue;
		const inMs = lines[i].time - timeMs;
		return inMs <= withinMs ? { part, inMs } : null;
	}
	return null;
}
