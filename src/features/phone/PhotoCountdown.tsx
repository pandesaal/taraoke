// "Smile!": the 3-2-1 before the host's camera records a highlight, on phones too.
import { useEffect, useMemo, useState } from "react";
import { Camera } from "lucide-react";
import { COUNTDOWN_MS, presetMoments } from "../highlights/moments";
import { useLobby } from "../lobby/useLobby";
import { usePhoneSinger } from "./usePhoneSinger";

const REFRESH_MS = 200;

export function PhotoCountdown() {
	const { room } = useLobby();
	const { lines, playback, getTimeMs } = usePhoneSinger();
	const moments = useMemo(() => presetMoments(lines), [lines]);
	const [count, setCount] = useState<number | null>(null);
	const active = Boolean(room?.highlights && !room.online) && playback?.status === "playing";

	useEffect(() => {
		if (!active) return;
		const timer = window.setInterval(() => {
			const timeMs = getTimeMs();
			const next = moments.find((m) => timeMs >= m.startMs - COUNTDOWN_MS && timeMs < m.startMs);
			const shown = next ? Math.ceil((next.startMs - timeMs) / 1000) : null;
			setCount((current) => (current === shown ? current : shown));
		}, REFRESH_MS);
		return () => window.clearInterval(timer);
	}, [active, moments, getTimeMs]);

	if (!active || count === null) return null;
	return (
		<p role="status" className="flex animate-pop-in items-center justify-center gap-2 rounded-full bg-sunny px-4 py-2 font-semibold text-ink">
			<Camera size={18} /> Smile! Highlight in {count}…
		</p>
	);
}
