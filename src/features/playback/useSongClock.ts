import { useCallback, useRef, useState } from "react";

/**
 * Song playback time that lyrics, the background video and pitch frames all
 * follow. Runs on its own timer, and is kept on the backing track with `sync()`
 * while one plays. Negative before the music starts (a lead-in).
 */
export function useSongClock() {
	const [playing, setPlaying] = useState(false);
	const state = useRef({ startedAt: 0, offsetMs: 0, playing: false });

	const getTimeMs = useCallback(() => {
		const s = state.current;
		return s.playing ? s.offsetMs + performance.now() - s.startedAt : s.offsetMs;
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

	/**
	 * Stops and rewinds to `startMs`: the start of the song, or before it (a
	 * negative time) to give the singer a lead-in before the music starts.
	 */
	const reset = useCallback((startMs = 0) => {
		state.current = { startedAt: 0, offsetMs: startMs, playing: false };
		setPlaying(false);
	}, []);

	return { playing, getTimeMs, play, pause, sync, reset };
}
