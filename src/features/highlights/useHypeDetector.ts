// Spots hype on the host: several loud singers at once, or a burst of reactions.
import { useEffect, useRef } from "react";
import { useLobby } from "../lobby/useLobby";

// Mic level (RMS) that counts as belting it out; quiet singing is around 0.02 to 0.05.
const LOUD_LEVEL = 0.08;
const LOUD_HOLD_MS = 1500;
const STALE_MS = 600;
const BURST_COUNT = 8;
const BURST_WINDOW_MS = 3000;
const CHECK_MS = 250;

interface Singer {
	micOn: boolean;
	receivedAt: number;
	level?: number;
}

export function useHypeDetector({
	enabled,
	getSingers,
	onHype,
}: {
	enabled: boolean;
	getSingers: () => Singer[];
	onHype: () => void;
}) {
	const { socket } = useLobby();
	const reactions = useRef<number[]>([]);

	useEffect(() => {
		if (!enabled) return;
		const onReaction = () => reactions.current.push(performance.now());
		socket.on("reaction", onReaction);
		return () => {
			socket.off("reaction", onReaction);
		};
	}, [enabled, socket]);

	useEffect(() => {
		if (!enabled) return;
		let loudSince: number | null = null;
		const timer = window.setInterval(() => {
			const now = performance.now();
			const singing = getSingers().filter((s) => s.micOn && now - s.receivedAt < STALE_MS);
			const loud = singing.filter((s) => (s.level ?? 0) >= LOUD_LEVEL).length;
			// Several singers; just the one if only one mic is on.
			const needed = Math.min(2, Math.max(1, singing.length));
			loudSince = singing.length > 0 && loud >= needed ? (loudSince ?? now) : null;
			reactions.current = reactions.current.filter((t) => now - t < BURST_WINDOW_MS);
			if ((loudSince !== null && now - loudSince >= LOUD_HOLD_MS) || reactions.current.length >= BURST_COUNT) {
				loudSince = null;
				reactions.current = [];
				onHype();
			}
		}, CHECK_MS);
		return () => window.clearInterval(timer);
	}, [enabled, getSingers, onHype]);
}
