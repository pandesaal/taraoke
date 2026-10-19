import { useEffect, useState } from "react";
import { ArrowLeft, RotateCcw, User } from "lucide-react";
import { panel, primaryButton, secondaryButton } from "../../components/styles";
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
		<div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-ink/90 p-4 backdrop-blur-md sm:p-8">
			<div className={`${panel} w-full max-w-2xl animate-pop-in overflow-hidden bg-ink-900/90`}>
				{/* Banner in the style of the "Currently singing" card. */}
				<div className="bg-brand px-6 py-5 sm:px-10 sm:py-6">
					<p className="font-display text-2xl tracking-wide sm:text-3xl">Song finished</p>
					<p className="truncate text-lg text-white/90">{title}</p>
				</div>

				<div className="flex flex-col gap-6 px-6 py-8 sm:px-10 sm:py-10">
					<h2 className="text-3xl sm:text-4xl">Scoreboard</h2>

					{result ? (
						<>
							<div className="flex items-center gap-4 sm:gap-6">
								<span className="font-display text-3xl text-white/90 sm:text-4xl">1</span>
								<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-magenta sm:size-16">
									<User size={30} fill="currentColor" strokeWidth={1.5} />
								</span>
								<p aria-live="polite" className="flex items-baseline gap-3">
									<span className="font-display text-[min(24vw,8rem)] leading-none text-brand tabular-nums">
										{Math.round(shown)}
									</span>
									<span className="text-2xl text-white/60">/ 100</span>
								</p>
							</div>
							<div
								className={`flex flex-wrap items-baseline justify-between gap-2 transition-all duration-500 ${
									counting ? "translate-y-2 opacity-0" : "opacity-100"
								}`}
							>
								<p className="font-display text-4xl tracking-wide text-sunny">{scoreRank(target)}</p>
								<p className="text-lg text-white/60">
									{result.notesHit} of {result.totalNotes} notes hit
								</p>
							</div>
						</>
					) : (
						<p className="text-xl text-white/70">
							This song has no reference notes, so it can't be scored. Re-add it from the Add a song page.
						</p>
					)}

					<div className="mt-2 flex flex-wrap gap-3">
						<button type="button" onClick={onReplay} className={`${primaryButton} px-7 py-3`}>
							<RotateCcw size={18} />
							Sing again
						</button>
						<button type="button" onClick={onExit} className={`${secondaryButton} px-7 py-3`}>
							<ArrowLeft size={18} />
							Back
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
