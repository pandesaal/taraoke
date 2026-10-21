import type { CSSProperties, Ref } from "react";
import type { Line } from "lrc-file-parser";

interface LyricsDisplayProps {
	lines: Line[];
	currentLine: number;
	/** The line being sung. Pass it to setLyricProgress() to wipe it as it's sung. */
	currentRef?: Ref<HTMLParagraphElement>;
	/** Whether to show the line after it underneath. Hidden during intros and breaks until it's nearly time. */
	showNext?: boolean;
}

/** Splits a lyric into words (kept as spans for the wipe) and the spaces between them. */
function WipedText({ text }: { text: string }) {
	const parts = text.split(/(\s+)/).filter(Boolean);
	const wordCount = parts.filter((part) => !/^\s+$/.test(part)).length;
	let index = 0;
	return parts.map((part, i) => {
		if (/^\s+$/.test(part)) return part;
		// Orange to pink across the lyric, like the brand gradient.
		const mix = wordCount > 1 ? (index++ / (wordCount - 1)) * 100 : 0;
		const style = {
			"--word-color": `color-mix(in oklab, var(--color-orange), var(--color-pink) ${mix}%)`,
		} as CSSProperties;
		return (
			<span key={i} data-lyric-word className="lyric-word" style={style}>
				{part}
			</span>
		);
	});
}

/** Shows the line being sung, with the next line underneath. */
export function LyricsDisplay({ lines, currentLine, currentRef, showNext = true }: LyricsDisplayProps) {
	const current = lines[currentLine];
	const next = showNext ? lines[currentLine + 1] : undefined;

	return (
		<div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-6 text-center">
			<p
				key={currentLine}
				ref={currentRef}
				className="min-h-[1.2em] animate-lyric-in text-4xl leading-tight font-bold text-balance [filter:drop-shadow(0_2px_6px_rgb(0_0_0/0.85))] md:text-6xl"
			>
				<WipedText text={current?.text ?? ""} />
			</p>
			<p className="min-h-[1.2em] text-2xl font-medium text-balance text-white/55 [text-shadow:0_2px_8px_rgb(0_0_0/0.8)] md:text-4xl">
				{next?.text ?? ""}
			</p>
		</div>
	);
}
