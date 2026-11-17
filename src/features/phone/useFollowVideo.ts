import { useEffect, useRef } from "react";

const IN_SYNC_MS = 50;
const SEEK_MS = 500;
// Seeking takes a moment on phones, so aim a little ahead.
const SEEK_AHEAD_MS = 150;

/** Keeps a muted copy of the music video in time with the host. */
export function useFollowVideo(getTimeMs: () => number, playing: boolean, enabled: boolean, rate = 1) {
	const videoRef = useRef<HTMLVideoElement>(null);
	useEffect(() => {
		const video = videoRef.current;
		if (!video || !enabled) return;
		if (!playing) {
			video.pause();
			return;
		}
		const timer = window.setInterval(() => {
			const timeMs = getTimeMs();
			if (timeMs < 0) return;
			if (video.paused) void video.play().catch(() => {});
			if (video.seeking) return;
			// Jump when far off; otherwise run a little fast or slow to catch up smoothly.
			const driftMs = video.currentTime * 1000 - timeMs;
			if (Math.abs(driftMs) > SEEK_MS) video.currentTime = (timeMs + SEEK_AHEAD_MS) / 1000;
			else video.playbackRate = rate * (Math.abs(driftMs) < IN_SYNC_MS ? 1 : 1 - Math.max(-0.1, Math.min(0.1, driftMs / 1000)));
		}, 250);
		return () => window.clearInterval(timer);
	}, [getTimeMs, playing, enabled, rate]);
	return videoRef;
}
