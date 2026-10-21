import { useEffect, useState } from "react";

/**
 * Counts from 0 up to `target` over `durationMs`, slowing down near the end like
 * a karaoke machine's score. Restarts when `target` changes; stays 0 while it's null.
 */
export function useCountUp(target: number | null, durationMs: number) {
	const [shown, setShown] = useState(0);

	useEffect(() => {
		if (target === null) return;
		const start = performance.now();
		let frame = 0;
		const tick = () => {
			const t = Math.min(1, (performance.now() - start) / durationMs);
			// Ease out, so it slows down dramatically near the final score.
			setShown(target * (1 - (1 - t) ** 4));
			if (t < 1) frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [target, durationMs]);

	return shown;
}
