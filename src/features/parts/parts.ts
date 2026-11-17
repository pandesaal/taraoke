// Splits a song's lyrics into parts for the singers in the lineup: verses are
// dealt to the singers in the lineup's (shuffled) order, and the chorus (lines that come
// back later in the song) goes to everyone. Every device works this out from
// the same lineup, so the host and the phones agree on who sings what.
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
// Longer stretches of lyrics are split into verses of up to this many lines, so
// one singer doesn't get half the song.
const MAX_VERSE_LINES = 4;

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

/**
 * Splits the sung lines (by index) into runs of verse or chorus: a run ends at a
 * blank line, a long pause, or where the song goes between verse and chorus.
 */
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

/** Who sings each lyric line, in the same order as `lines`. */
export function dealParts(lines: LyricLine[], lineup: Pick<Lineup, "singers">): Part[] {
	const parts: Part[] = lines.map((line) => (isSung(line) ? ALL : null));
	const order = lineup.singers;
	if (order.length === 0) return parts;

	// Lines that come back in the song (near enough) are the chorus.
	const texts = lines.map((line) => (isSung(line) ? normalize(line.text) : ""));
	const repeats = (i: number) => texts.some((other, j) => j !== i && other && alike(texts[i], other));
	const all = runs(lines, repeats);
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
