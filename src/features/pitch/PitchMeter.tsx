import { useCallback, useState } from "react";
import { Mic, MicOff } from "lucide-react";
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
		<div className="flex w-full flex-col items-center gap-6">
			{status === "denied" && (
				<p className="max-w-md text-center text-red-400">
					Microphone access was blocked. Allow it in your browser's site settings, then try
					again.
				</p>
			)}
			{status === "error" && <p className="max-w-md text-center text-red-400">Error: {error}</p>}

			<section
				aria-live="polite"
				className="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-8 shadow-lg shadow-black/40"
			>
				<div className="text-8xl leading-none font-semibold text-white tabular-nums">
					{pitch ? (
						<>
							{pitch.note}
							<sub className="text-4xl text-zinc-500">{pitch.octave}</sub>
						</>
					) : (
						"–"
					)}
				</div>
				<div className="min-h-[1.5em] font-mono text-xl text-white">
					{pitch ? `${pitch.frequency.toFixed(1)} Hz` : listening ? "Sing something…" : ""}
				</div>

				<div
					aria-label="Cents off from the nearest note"
					className="relative h-8 w-full overflow-hidden rounded-lg bg-zinc-900"
				>
					<div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-zinc-700" />
					{pitch && (
						<div
							className={`absolute inset-y-1 w-1.5 -translate-x-1/2 rounded-full transition-[left] duration-75 ease-linear ${
								inTune ? "bg-green-500" : "bg-purple-500"
							}`}
							style={{ left: `${50 + pitch.cents}%` }}
						/>
					)}
				</div>
				<div className="min-h-[1.5em] font-mono text-zinc-400">
					{pitch ? `${pitch.cents > 0 ? "+" : ""}${pitch.cents} cents` : ""}
				</div>

				<div
					aria-label="Input volume"
					className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900"
				>
					<div
						className="h-full bg-purple-500/50"
						style={{ width: `${Math.min(volume * 400, 100)}%` }}
					/>
				</div>
			</section>

			<button
				type="button"
				onClick={listening ? stop : start}
				disabled={status === "requesting"}
				className="inline-flex cursor-pointer items-center gap-2 rounded-full border-2 border-purple-500/50 bg-purple-500/10 px-6 py-3 font-medium text-white hover:border-purple-500 disabled:cursor-wait disabled:opacity-60"
			>
				{listening ? <MicOff size={20} /> : <Mic size={20} />}
				{status === "requesting" ? "Waiting for permission…" : listening ? "Stop" : "Start microphone"}
			</button>
		</div>
	);
}
