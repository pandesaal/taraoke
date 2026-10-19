import type { Ref } from "react";
import type { Line } from "lrc-file-parser";

interface LyricsDisplayProps {
	lines: Line[];
	currentLine: number;
	/** The line being sung. Set its `--sung` CSS variable (e.g. "40%") to wipe it as it's sung. */
	currentRef?: Ref<HTMLSpanElement>;
}

/** Shows the line being sung, with the next line underneath. */
export function LyricsDisplay({ lines, currentLine, currentRef }: LyricsDisplayProps) {
	const current = lines[currentLine];
	const next = lines[currentLine + 1];

	return (
		<div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-6 text-center">
			<p
				key={currentLine}
				className="min-h-[1.2em] animate-lyric-in text-4xl leading-tight font-bold text-balance md:text-6xl"
			>
				<span ref={currentRef} className="lyric-wipe">
					{current?.text ?? ""}
				</span>
			</p>
			<p className="min-h-[1.2em] text-2xl font-medium text-balance text-white/55 [text-shadow:0_2px_8px_rgb(0_0_0/0.8)] md:text-4xl">
				{next?.text ?? ""}
			</p>
		</div>
	);
}
