import { useCallback, useRef, useState } from "react";

/** Song playback time that lyrics, the background video and pitch frames all follow. */
export function useSongClock() {
	const [playing, setPlaying] = useState(false);
	const state = useRef({ startedAt: 0, offsetMs: 0, playing: false, rate: 1 });

	const getTimeMs = useCallback(() => {
		const s = state.current;
		return s.playing ? s.offsetMs + (performance.now() - s.startedAt) * s.rate : s.offsetMs;
	}, []);

	const play = useCallback(() => {
		const s = state.current;
		if (s.playing) return;
		s.startedAt = performance.now();
		s.playing = true;
		setPlaying(true);
	}, []);

	const pause = useCallback(() => {
		const s = state.current;
		if (!s.playing) return;
		s.offsetMs = getTimeMs();
		s.playing = false;
		setPlaying(false);
	}, [getTimeMs]);

	/** Moves the clock to `timeMs` without stopping it, e.g. to follow the music. */
	const sync = useCallback((timeMs: number) => {
		const s = state.current;
		s.offsetMs = timeMs;
		s.startedAt = performance.now();
	}, []);

	/** Stops and rewinds to `startMs` (negative for a lead-in). */
	const reset = useCallback((startMs = 0) => {
		state.current = { ...state.current, startedAt: 0, offsetMs: startMs, playing: false };
		setPlaying(false);
	}, []);

	/** Song milliseconds per real millisecond (the playback speed). */
	const setRate = useCallback(
		(rate: number) => {
			const s = state.current;
			s.offsetMs = getTimeMs();
			s.startedAt = performance.now();
			s.rate = rate;
		},
		[getTimeMs],
	);

	return { playing, getTimeMs, play, pause, sync, reset, setRate };
}
