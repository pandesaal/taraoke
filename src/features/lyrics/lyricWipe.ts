// Drives the karaoke wipe on the lyric being sung (see LyricsDisplay and the
// lyric-word utility in index.css). Called every frame, so it updates styles
// directly instead of re-rendering.

/**
 * Fills the first `progress` (0 to 1) of the lyric in `container`, word by word in
 * reading order, so a lyric that wraps fills its first line before the second.
 * Progress is shared out by characters, so longer words take longer to fill.
 */
export function setLyricProgress(container: HTMLElement | null, progress: number) {
	if (!container) return;
	const words = container.querySelectorAll<HTMLElement>("[data-lyric-word]");
	let total = 0;
	words.forEach((word) => (total += word.textContent?.length ?? 0));
	let remaining = progress * total;
	words.forEach((word) => {
		const length = word.textContent?.length || 1;
		const fill = Math.min(1, Math.max(0, remaining / length));
		remaining -= length;
		word.style.setProperty("--sung", `${fill * 100}%`);
	});
}
