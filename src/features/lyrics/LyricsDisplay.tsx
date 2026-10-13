import type { Line } from "lrc-file-parser";

interface LyricsDisplayProps {
	lines: Line[];
	currentLine: number;
}

/** Shows the line being sung, with the next line underneath. */
export function LyricsDisplay({ lines, currentLine }: LyricsDisplayProps) {
	const current = lines[currentLine];
	const next = lines[currentLine + 1];

	return (
		<div className="flex flex-col items-center gap-3 px-4 text-center [text-shadow:0_2px_8px_rgb(0_0_0/0.8)]">
			<p
				key={currentLine}
				className="min-h-[1.2em] animate-lyric-in text-3xl font-semibold text-balance text-white md:text-5xl"
			>
				{current?.text ?? ""}
			</p>
			<p className="min-h-[1.2em] text-xl text-balance text-white/50 md:text-3xl">
				{next?.text ?? ""}
			</p>
		</div>
	);
}
