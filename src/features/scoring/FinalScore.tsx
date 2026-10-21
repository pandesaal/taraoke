import { ArrowLeft, RotateCcw } from "lucide-react";
import { primaryButton, secondaryButton } from "../../components/styles";
import type { Song } from "../../songs/song";
import { scoreRank, type ScoreResult } from "./score";
import { useCountUp } from "./useCountUp";

// The score counts up like on a karaoke machine before the rank is revealed.
const COUNT_UP_MS = 3000;

interface FinalScoreProps {
	song: Song;
	/** Null when the song has no notes to score against. */
	result: ScoreResult | null;
	onReplay: () => void;
	onExit: () => void;
}

/** Takes over the stage when the song ends, with the score as big as it gets, like a karaoke machine. */
export function FinalScore({ song, result, onReplay, onExit }: FinalScoreProps) {
	const target = result?.score ?? 0;
	const shown = useCountUp(result ? target : null, COUNT_UP_MS);
	const revealed = result !== null && shown >= target;
	// As big as fits: a perfect 100 has a third digit to make room for.
	const size = target >= 100 ? "text-[min(34vw,50svh)]" : "text-[min(50vw,50svh)]";

	return (
		<div className="absolute inset-0 z-20 overflow-y-auto bg-ink-950 bg-[radial-gradient(ellipse_at_center,rgb(254_39_214/0.18),transparent_65%)]">
			<div className="flex min-h-full flex-col items-center justify-between gap-6 px-6 py-10 text-center">
				<div>
					<p className="text-sm font-semibold tracking-[0.35em] text-orange uppercase">
						Your score
					</p>
					<p className="mt-2 text-xl text-white/70 md:text-2xl">
						{song.title}
						{song.artist && <span className="text-white/40"> · {song.artist}</span>}
					</p>
				</div>

				{result ? (
					<div className="flex flex-col items-center">
						<p
							aria-live="polite"
							className={`font-display ${size} leading-[0.85] text-brand tabular-nums filter-[drop-shadow(0_6px_30px_rgb(254_46_159/0.35))]`}>
							{Math.round(shown)}
						</p>
						<div
							className={`flex flex-col items-center gap-2 transition-all duration-500 ${
								revealed ? "opacity-100" : "translate-y-3 opacity-0"
							}`}>
							<p className="font-display text-5xl tracking-wide text-sunny md:text-7xl">
								{scoreRank(target)}
							</p>
							<p className="text-lg text-white/60 md:text-xl">
								{result.notesHit} of {result.totalNotes} notes hit
							</p>
						</div>
					</div>
				) : (
					<p className="max-w-xl text-2xl text-white/70">
						This song has no reference notes, so it can't be scored. Re-add it from the Add a song
						page.
					</p>
				)}

				<div className="flex flex-wrap justify-center gap-3">
					<button type="button" onClick={onReplay} className={`${primaryButton} px-8 py-3 text-lg`}>
						<RotateCcw size={20} />
						Sing again
					</button>
					<button type="button" onClick={onExit} className={`${secondaryButton} px-8 py-3 text-lg`}>
						<ArrowLeft size={20} />
						Back
					</button>
				</div>
			</div>
		</div>
	);
}
