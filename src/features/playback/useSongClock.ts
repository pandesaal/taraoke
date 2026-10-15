import { useCallback, useRef, useState } from "react";

/**
 * Song playback time that lyrics, the background video and pitch frames all
 * follow. Placeholder until the backing track exists: then the BGM player's
 * current time (see bgmPlayer.ts) should become the clock instead.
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

	/** Stops and rewinds to the start of the song. */
	const reset = useCallback(() => {
		state.current = { startedAt: 0, offsetMs: 0, playing: false };
		setPlaying(false);
	}, []);

	return { playing, getTimeMs, play, pause, reset };
}
