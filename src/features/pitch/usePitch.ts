import { useCallback, useEffect, useRef, useState } from "react";
import { startPitchDetector, type PitchDetector, type PitchListener } from "./pitchDetector";

export type MicStatus = "idle" | "requesting" | "listening" | "denied" | "error";

/**
 * Runs pitch detection in the background. Readings go to `onReading` instead of
 * React state, so the component using this doesn't re-render every frame.
 * `start()` must be called from a user gesture (e.g. a click) for mic access.
 */
export function usePitch(onReading: PitchListener) {
	const [status, setStatus] = useState<MicStatus>("idle");
	const [error, setError] = useState<string | null>(null);
	const detectorRef = useRef<PitchDetector | null>(null);
	const onReadingRef = useRef(onReading);

	useEffect(() => {
		onReadingRef.current = onReading;
	}, [onReading]);

	const stop = useCallback(() => {
		detectorRef.current?.stop();
		detectorRef.current = null;
		setStatus("idle");
	}, []);

	const start = useCallback(async () => {
		if (detectorRef.current) return;
		setError(null);
		setStatus("requesting");
		try {
			detectorRef.current = await startPitchDetector((reading, volume) =>
				onReadingRef.current(reading, volume),
			);
			setStatus("listening");
		} catch (err) {
			const denied =
				err instanceof DOMException &&
				(err.name === "NotAllowedError" || err.name === "SecurityError");
			setStatus(denied ? "denied" : "error");
			setError(err instanceof Error ? err.message : String(err));
		}
	}, []);

	useEffect(() => () => detectorRef.current?.stop(), []);

	/** The running detector's latencies (see PitchDetector), or null when it isn't running. */
	const latency = useCallback(() => {
		const detector = detectorRef.current;
		return detector ? { inputMs: detector.inputLatencyMs, outputMs: detector.outputLatencyMs } : null;
	}, []);

	return { status, error, start, stop, latency };
}
