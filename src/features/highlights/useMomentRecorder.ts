// On the host: counts down to each moment and records it from the camera.
import { useCallback, useEffect, useRef, useState } from "react";
import { startRecording, type Recording } from "./camera";
import { COUNTDOWN_MS, MAX_CLIPS_PER_SONG, type Moment } from "./moments";

const CHECK_MS = 100;
// A clip cut short (the song skipped or ended early) is kept if it's at least this long.
const MIN_KEPT_MS = 3000;
// A detected hype moment records this long, starting right away.
const HYPE_MS = 10_000;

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
	// Hype moments detected during this try, added to the preset ones.
	const hype = useRef<Moment[]>([]);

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
		hype.current = [];
	}, [attempt]);

	/** Something exciting is happening: record now, if there's room (presets come first). */
	const triggerHype = useCallback(() => {
		if (!stream || active.current) return;
		const timeMs = getTimeMs();
		const endMs = timeMs + HYPE_MS;
		const clash = moments.some((m) => m.startMs - COUNTDOWN_MS < endMs && m.endMs > timeMs);
		if (clash || moments.length + hype.current.length >= MAX_CLIPS_PER_SONG) return;
		hype.current = [...hype.current, { startMs: timeMs, endMs, kind: "hype" }];
	}, [stream, getTimeMs, moments]);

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
				const now = [...moments, ...hype.current].find(
					(m) => !done.current.has(m) && timeMs >= m.startMs && timeMs < m.endMs - MIN_KEPT_MS,
				);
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

	return { countdown: stream ? countdown : null, recording: stream !== null && recording, triggerHype };
}
