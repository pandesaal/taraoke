import { useCallback, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { panel, primaryButton } from "../../components/styles";
import type { PitchReading } from "./notes";
import { SILENCE_THRESHOLD, type PitchListener } from "./pitchDetector";
import { usePitch } from "./usePitch";

/** Visible pitch readout, for demoing and testing the pitch detector. */
export function PitchMeter() {
	const [pitch, setPitch] = useState<PitchReading | null>(null);
	const [volume, setVolume] = useState(0);

	const handlePitch = useCallback<PitchListener>((reading, level) => {
		// Keep showing the last note through brief detection misses while still singing.
		setPitch((previous) => reading ?? (level > SILENCE_THRESHOLD ? previous : null));
		setVolume(level);
	}, []);
	const { status, error, start, stop: stopMic } = usePitch(handlePitch);

	const stop = () => {
		stopMic();
		setPitch(null);
		setVolume(0);
	};

	const listening = status === "listening";
	const inTune = pitch !== null && Math.abs(pitch.cents) <= 10;

	return (
		<div className="flex w-full flex-col items-center gap-8">
			{status === "denied" && (
				<p className="max-w-md text-center text-pink">
					Microphone access was blocked. Allow it in your browser's site settings, then try
					again.
				</p>
			)}
			{status === "error" && <p className="max-w-md text-center text-pink">Error: {error}</p>}

			<section
				aria-live="polite"
				className={`${panel} flex w-full max-w-xl flex-col items-center gap-4 p-8 md:p-12`}
			>
				<div
					className={`font-display text-9xl leading-none tabular-nums transition-colors ${
						inTune ? "text-brand" : "text-white"
					}`}
				>
					{pitch ? (
						<>
							{pitch.note}
							<sub className="text-5xl text-white/40">{pitch.octave}</sub>
						</>
					) : (
						"–"
					)}
				</div>
				<div className="min-h-[1.5em] text-xl text-white/80 tabular-nums">
					{pitch ? `${pitch.frequency.toFixed(1)} Hz` : listening ? "Sing something…" : "Start the mic to begin"}
				</div>

				<div
					aria-label="Cents off from the nearest note"
					className="relative mt-2 h-10 w-full overflow-hidden rounded-full bg-ink-900"
				>
					<div className="absolute inset-y-2 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-white/20" />
					{pitch && (
						<div
							className={`absolute inset-y-1.5 w-2 -translate-x-1/2 rounded-full transition-[left] duration-75 ease-linear ${
								inTune ? "bg-sunny" : "bg-magenta"
							}`}
							style={{ left: `${50 + pitch.cents}%` }}
						/>
					)}
				</div>
				<div className="min-h-[1.5em] text-white/60 tabular-nums">
					{pitch ? `${pitch.cents > 0 ? "+" : ""}${pitch.cents} cents` : ""}
				</div>

				<div aria-label="Input volume" className="h-1.5 w-full overflow-hidden rounded-full bg-ink-900">
					<div className="h-full bg-brand" style={{ width: `${Math.min(volume * 400, 100)}%` }} />
				</div>
			</section>

			<button
				type="button"
				onClick={listening ? stop : start}
				disabled={status === "requesting"}
				className={`${primaryButton} px-8 py-3 text-lg disabled:cursor-wait`}
			>
				{listening ? <MicOff size={20} /> : <Mic size={20} />}
				{status === "requesting" ? "Waiting for permission…" : listening ? "Stop" : "Start microphone"}
			</button>
		</div>
	);
}
