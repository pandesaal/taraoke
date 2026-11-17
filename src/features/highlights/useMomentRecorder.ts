// On the host: counts down to each moment and records it from the camera.
import { useEffect, useRef, useState } from "react";
import { startRecording, type Recording } from "./camera";
import { COUNTDOWN_MS, type Moment } from "./moments";

const CHECK_MS = 100;
// A clip cut short (the song skipped or ended early) is kept if it's at least this long.
const MIN_KEPT_MS = 3000;

export function useMomentRecorder({
	stream,
	moments,
	getTimeMs,
	playing,
	attempt,
	onClip,
}: {
	stream: MediaStream | null;
	moments: Moment[];
	getTimeMs: () => number;
	playing: boolean;
	/** A restart records the song's moments again. */
	attempt: number;
	/** A finished clip, with the song time it covers. */
	onClip: (clip: { startMs: number; endMs: number; kind: Moment["kind"]; attempt: number }, video: Blob) => void;
}) {
	const [countdown, setCountdown] = useState<number | null>(null);
	const [recording, setRecording] = useState(false);
	const active = useRef<{ moment: Moment; recording: Recording; startedAt: number; attempt: number } | null>(null);
	const attemptRef = useRef(attempt);
	useEffect(() => {
		attemptRef.current = attempt;
	}, [attempt]);
	const done = useRef(new Set<Moment>());

	// Saves (or drops, if too short) whatever is being recorded.
	const finishRef = useRef<(endMs: number) => Promise<void>>(async () => {});
	useEffect(() => {
		finishRef.current = async (endMs: number) => {
			const current = active.current;
			if (!current) return;
			active.current = null;
			setRecording(false);
			const blob = await current.recording.stop();
			if (endMs - current.startedAt < MIN_KEPT_MS) return;
			onClip({ startMs: current.startedAt, endMs, kind: current.moment.kind, attempt: current.attempt }, blob);
		};
	}, [onClip]);

	// A new attempt records every moment again.
	useEffect(() => {
		done.current = new Set();
	}, [attempt]);

	useEffect(() => {
		if (!stream) return;
		// Song time at the last check: where recording really stopped if someone scrubs away.
		let lastMs = getTimeMs();
		const timer = window.setInterval(() => {
			const timeMs = getTimeMs();
			const scrubbed = Math.abs(timeMs - lastMs) > CHECK_MS * 5;
			const before = lastMs;
			lastMs = timeMs;
			const current = active.current;
			if (current) {
				if (!playing) current.recording.pause();
				else current.recording.resume();
				// Done, or scrubbed out of the moment.
				if (timeMs >= current.moment.endMs || timeMs < current.moment.startMs - 1000)
					void finishRef.current(Math.min(scrubbed ? before : timeMs, current.moment.endMs));
			} else if (playing) {
				const now = moments.find((m) => !done.current.has(m) && timeMs >= m.startMs && timeMs < m.endMs - MIN_KEPT_MS);
				if (now) {
					done.current.add(now);
					active.current = { moment: now, recording: startRecording(stream), startedAt: timeMs, attempt: attemptRef.current };
					setRecording(true);
				}
			}
			const next = moments.find((m) => m.kind === "preset" && !done.current.has(m) && timeMs >= m.startMs - COUNTDOWN_MS && timeMs < m.startMs);
			const count = playing && next ? Math.ceil((next.startMs - timeMs) / 1000) : null;
			setCountdown((shown) => (shown === count ? shown : count));
		}, CHECK_MS);
		return () => window.clearInterval(timer);
	}, [stream, moments, getTimeMs, playing]);

	// The song ends or changes: keep what was recorded.
	useEffect(() => () => void finishRef.current(getTimeMs()), [getTimeMs]);

	return { countdown: stream ? countdown : null, recording: stream !== null && recording };
}
