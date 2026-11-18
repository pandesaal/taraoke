// Comparing sung or spoken words, which are often misheard.

/** Lowercase letters and digits only, accents removed. */
export const normalizeWord = (text: string) =>
	text
		.normalize("NFD")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "");

export const wordsOf = (text: string) => text.split(/\s+/).map(normalizeWord).filter(Boolean);

/** 0 to 1, by edit distance. Short words have to match exactly. */
export function wordSimilarity(a: string, b: string) {
	if (a === b) return 1;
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
	return 1 - row[b.length] / Math.max(a.length, b.length);
}

export interface LrcLine {
	/** Seconds. */
	time: number;
	text: string;
}

/** An LRC file's lines in time order; blank ones (screen clears) included. */
export function parseLrcLines(lrc: string): LrcLine[] {
	const lines: LrcLine[] = [];
	for (const line of lrc.split("\n")) {
		const match = line.match(/^((?:\[\d+:\d+(?:\.\d+)?\])+)(.*)$/);
		if (!match) continue;
		for (const [, minutes, seconds] of match[1].matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) {
			lines.push({ time: Number(minutes) * 60 + Number(seconds), text: match[2].trim() });
		}
	}
	return lines.sort((a, b) => a.time - b.time);
}
