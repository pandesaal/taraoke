// Plays a Guess the Song clip from the backing track, on the host (and, online, on every phone).
import { useEffect, useRef, useState } from "react";
import type { QuizState } from "../../../shared/quiz";
import { serverNow } from "../../lib/serverClock";
import { fileUrl } from "../../songs/library";

/** Plays the instrumental clip when the server says, and stops it when it's over or someone buzzes. */
export function useClip(quiz: QuizState, volume: number) {
	const audioRef = useRef<HTMLAudioElement>(null);
	const [blocked, setBlocked] = useState(false);
	const { songId, startMs, lengthMs, at } = quiz.clip;
	const playing = quiz.phase === "clip";

	useEffect(() => {
		if (audioRef.current) audioRef.current.volume = volume;
	}, [volume]);

	useEffect(() => {
		const audio = audioRef.current;
		if (!audio) return;
		audio.pause();
		if (!playing) return;
		const endIn = at + lengthMs - serverNow();
		if (endIn <= 0) return;
		// Seeks ahead during the lead-in, so the clip starts on time.
		const seek = () => (audio.currentTime = startMs / 1000);
		if (audio.readyState >= 1) seek();
		else audio.addEventListener("loadedmetadata", seek, { once: true });
		const begin = () => {
			// Joined late (a reload): pick up where the clip is now.
			audio.currentTime = (startMs + Math.max(0, serverNow() - at)) / 1000;
			audio.play().then(
				() => setBlocked(false),
				(err) => err instanceof DOMException && err.name === "NotAllowedError" && setBlocked(true),
			);
		};
		const timers = [window.setTimeout(begin, Math.max(0, at - serverNow())), window.setTimeout(() => audio.pause(), endIn)];
		return () => {
			for (const timer of timers) window.clearTimeout(timer);
			audio.removeEventListener("loadedmetadata", seek);
			audio.pause();
		};
	}, [songId, startMs, lengthMs, at, playing]);

	const unblock = () => {
		const audio = audioRef.current;
		if (!audio) return;
		setBlocked(false);
		const elapsed = serverNow() - at;
		if (playing && elapsed >= 0 && elapsed < lengthMs) {
			audio.currentTime = (startMs + elapsed) / 1000;
			void audio.play().catch(() => setBlocked(true));
		} else {
			// Between clips: a silent play from the tap lets the next clip start on its own.
			audio.muted = true;
			void audio
				.play()
				.then(() => audio.pause())
				.catch(() => {})
				.finally(() => (audio.muted = false));
		}
	};

	return { audio: <audio ref={audioRef} src={fileUrl(songId, "bgm")} preload="auto" />, blocked, unblock };
}
