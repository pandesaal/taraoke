import { useEffect, useState } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { scoreRank, type ScoreResult } from "./score";

// The score counts up like on a karaoke machine before the rank is revealed.
const COUNT_UP_MS = 3000;

interface ScoreScreenProps {
	title: string;
	/** Null when the song has no notes to score against. */
	result: ScoreResult | null;
	onReplay: () => void;
	onExit: () => void;
}

export function ScoreScreen({ title, result, onReplay, onExit }: ScoreScreenProps) {
	const target = result?.score ?? 0;
	const [shown, setShown] = useState(0);
	const counting = shown < target;

	useEffect(() => {
		if (!result) return;
		const start = performance.now();
		let frame = 0;
		const tick = () => {
			const t = Math.min(1, (performance.now() - start) / COUNT_UP_MS);
			// Ease out, so it slows down dramatically near the final score.
			setShown(target * (1 - (1 - t) ** 4));
			if (t < 1) frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [result, target]);

	return (
		<div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-6 bg-black/85 px-4 text-center backdrop-blur-sm">
			<p className="text-lg tracking-[0.3em] text-white/60 uppercase">{title}</p>

			{result ? (
				<>
					<p className="text-2xl font-medium text-white/80">Your score</p>
					<p
						aria-live="polite"
						className="bg-linear-to-b from-yellow-200 via-yellow-400 to-amber-600 bg-clip-text text-[min(30vw,14rem)] leading-none font-black text-transparent tabular-nums [filter:drop-shadow(0_0_40px_rgb(250_204_21/0.35))]"
					>
						{Math.round(shown)}
					</p>
					<p className="-mt-4 text-xl text-white/50">out of 100</p>
					<p
						className={`text-4xl font-bold transition-all duration-500 md:text-5xl ${
							counting ? "translate-y-2 opacity-0" : "opacity-100"
						}`}
					>
						{scoreRank(target)}
					</p>
					<p className={`text-white/60 transition-opacity duration-500 ${counting ? "opacity-0" : "opacity-100"}`}>
						{result.notesHit} of {result.totalNotes} notes hit
					</p>
				</>
			) : (
				<p className="max-w-md text-xl text-white/70">
					This song has no reference notes, so it can't be scored. Re-add it from the Add a song page.
				</p>
			)}

			<div className="mt-4 flex flex-wrap justify-center gap-3">
				<button
					type="button"
					onClick={onReplay}
					className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 font-medium text-black hover:bg-white/90"
				>
					<RotateCcw size={18} />
					Sing again
				</button>
				<button
					type="button"
					onClick={onExit}
					className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/30 px-6 py-3 text-white/80 hover:border-white hover:text-white"
				>
					<ArrowLeft size={18} />
					Back
				</button>
			</div>
		</div>
	);
}
