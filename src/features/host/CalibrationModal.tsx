// Tap-along: 8 clicks from the host's speakers; the taps' lag behind them is the speaker delay.
import { useEffect, useRef, useState } from "react";
import { primaryButton, secondaryButton } from "../../components/styles";
import { Modal } from "../lobby/ui";
import { useLobby } from "../lobby/useLobby";
import { saveHostOutputMs, skipCalibration, tapOffsetMs } from "./calibration";

const BEATS = 8;
const BEAT_MS = 600;
// The first click comes this long after Start, so the room is ready.
const LEAD_IN_S = 1;
const CLICK_S = 0.05;

type Phase = { kind: "intro" } | { kind: "running"; beat: number } | { kind: "result"; ms: number } | { kind: "failed" };

export function CalibrationModal({ onClose }: { onClose: () => void }) {
	const { socket } = useLobby();
	const [phase, setPhase] = useState<Phase>({ kind: "intro" });
	const context = useRef<AudioContext | null>(null);
	const startS = useRef(0);
	const taps = useRef<number[]>([]);

	const tap = () => {
		const ctx = context.current;
		if (ctx) taps.current.push((ctx.currentTime - startS.current) * 1000);
	};

	const start = () => {
		void context.current?.close();
		const ctx = new AudioContext();
		context.current = ctx;
		taps.current = [];
		startS.current = ctx.currentTime + LEAD_IN_S;
		for (let i = 0; i < BEATS; i++) {
			const at = startS.current + (i * BEAT_MS) / 1000;
			const osc = new OscillatorNode(ctx, { frequency: i % 4 === 0 ? 1320 : 880 });
			const gain = new GainNode(ctx, { gain: 0 });
			gain.gain.setValueAtTime(0.6, at);
			gain.gain.exponentialRampToValueAtTime(0.001, at + CLICK_S);
			osc.connect(gain).connect(ctx.destination);
			osc.start(at);
			osc.stop(at + CLICK_S);
		}
		setPhase({ kind: "running", beat: 0 });
	};

	// Counts the beats on screen, then works out the result after the last one.
	const running = phase.kind === "running";
	useEffect(() => {
		if (!running) return;
		const timer = window.setInterval(() => {
			const ctx = context.current;
			if (!ctx) return;
			const beat = Math.floor(((ctx.currentTime - startS.current) * 1000) / BEAT_MS) + 1;
			if (beat <= BEATS) {
				setPhase({ kind: "running", beat: Math.max(0, beat) });
				return;
			}
			const beats = Array.from({ length: BEATS }, (_, i) => i * BEAT_MS);
			const ms = tapOffsetMs(beats, taps.current);
			setPhase(ms === null ? { kind: "failed" } : { kind: "result", ms });
		}, 50);
		const onKey = (event: KeyboardEvent) => {
			if (event.code !== "Space") return;
			event.preventDefault();
			tap();
		};
		window.addEventListener("keydown", onKey);
		return () => {
			window.clearInterval(timer);
			window.removeEventListener("keydown", onKey);
		};
	}, [running]);

	useEffect(() => () => void context.current?.close(), []);

	const skip = () => {
		skipCalibration();
		onClose();
	};
	const save = (ms: number) => {
		saveHostOutputMs(ms);
		socket.emit("room:settings", { hostOutputMs: ms });
		onClose();
	};

	return (
		<Modal title="Speaker check" onClose={skip}>
			{phase.kind === "intro" && (
				<p className="text-white/80">
					Turn the speakers up. You'll hear 8 clicks: tap the button (or the space bar) on each one, in time with
					what you hear. This lines the lyrics up with your speakers.
				</p>
			)}
			{phase.kind === "running" && (
				<button
					type="button"
					onPointerDown={tap}
					className="flex h-40 w-full cursor-pointer items-center justify-center rounded-3xl bg-brand font-display text-5xl select-none active:scale-95">
					{phase.beat === 0 ? "Get ready…" : `Tap! ${phase.beat}/${BEATS}`}
				</button>
			)}
			{phase.kind === "result" && <p className="text-xl">Your speakers are about {phase.ms} ms behind.</p>}
			{phase.kind === "failed" && <p className="text-xl">Not enough taps landed on the clicks. Try again?</p>}
			<div className="mt-6 flex flex-wrap justify-end gap-3">
				<button type="button" onClick={skip} className={secondaryButton}>
					Skip
				</button>
				{phase.kind !== "running" && phase.kind !== "intro" && (
					<button type="button" onClick={start} className={secondaryButton}>
						Try again
					</button>
				)}
				{phase.kind === "intro" && (
					<button type="button" onClick={start} className={primaryButton}>
						Start
					</button>
				)}
				{phase.kind === "result" && (
					<button type="button" onClick={() => save(phase.ms)} className={primaryButton}>
						Save
					</button>
				)}
			</div>
		</Modal>
	);
}
