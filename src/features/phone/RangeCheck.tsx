// Quick range check: the singer holds their lowest comfortable note, then their highest.
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";
import { parseVoiceRange, type VoiceRange } from "../../../shared/voice";
import { primaryButton, secondaryButton } from "../../components/styles";
import { frequencyToMidi } from "../pitch/notes";
import type { PitchListener } from "../pitch/pitchDetector";
import { usePitch } from "../pitch/usePitch";
import { noteName, stableNote } from "./stableNote";

type Step = "start" | "low" | "high" | "tooSmall";

// In the high step, a held note this close to the low one is the singer still on it, not their top.
const SAME_NOTE = 2;

export function RangeCheck({
	onDone,
	onSkip,
	intro = true,
}: {
	onDone: (range: VoiceRange) => void;
	onSkip: () => void;
	/** False where the page already says what the check is (the join guide). */
	intro?: boolean;
}) {
	const [step, setStep] = useState<Step>("start");
	const [low, setLow] = useState<number | null>(null);
	const stepRef = useRef<Step>("start");
	const lowRef = useRef<number | null>(null);
	const readings = useRef<number[]>([]);
	// Set after usePitch below; read when a reading arrives.
	const finish = useRef<(range: VoiceRange) => void>(() => {});

	const go = (next: Step) => {
		stepRef.current = next;
		readings.current = [];
		setStep(next);
	};

	const onReading = useCallback<PitchListener>(
		(reading) => {
			const current = stepRef.current;
			if (current !== "low" && current !== "high") return;
			// A gap starts the hold over.
			if (!reading) {
				readings.current = [];
				return;
			}
			readings.current.push(frequencyToMidi(reading.frequency));
			const held = stableNote(readings.current);
			if (held === null) return;
			if (current === "low") {
				lowRef.current = held;
				setLow(held);
				go("high");
				return;
			}
			const first = lowRef.current ?? held;
			if (Math.abs(held - first) <= SAME_NOTE) return;
			const range = parseVoiceRange({ lowMidi: Math.min(first, held), highMidi: Math.max(first, held) });
			if (range) finish.current(range);
			else go("tooSmall");
		},
		[],
	);
	const { status, start, stop: stopMic } = usePitch(onReading);
	useEffect(() => {
		finish.current = (range) => {
			stopMic();
			onDone(range);
		};
	}, [stopMic, onDone]);

	const begin = async () => {
		lowRef.current = null;
		setLow(null);
		go("low");
		await start();
	};
	const skip = () => {
		stopMic();
		onSkip();
	};

	return (
		<div className="flex flex-col items-center gap-4 text-center">
			{step === "start" && intro && <p className="text-white/80">Sing your lowest note, then your highest, so songs sit in your octave.</p>}
			{step === "low" && <p className="text-xl">Sing your lowest comfortable note… and hold it.</p>}
			{step === "high" && (
				<>
					<p className="text-white/60">Lowest: {low !== null && noteName(low)}</p>
					<p className="text-xl">…now your highest. Hold it.</p>
				</>
			)}
			{step === "tooSmall" && <p className="text-xl">That range looks too small. Try again?</p>}
			{(step === "low" || step === "high") && (
				<p className="flex items-center gap-2 text-sm text-white/60">
					<Mic size={16} className={status === "listening" ? "animate-pulse text-brand" : ""} />
					{status === "listening" ? "Listening…" : status === "denied" ? "Allow the mic to do the check." : "Starting the mic…"}
				</p>
			)}
			<div className="flex flex-wrap justify-center gap-3">
				{(step === "start" || step === "tooSmall") && (
					<button type="button" onClick={() => void begin()} className={primaryButton}>
						<Mic size={18} /> {step === "start" ? "Start" : "Try again"}
					</button>
				)}
				<button type="button" onClick={skip} className={secondaryButton}>
					Skip
				</button>
			</div>
		</div>
	);
}
