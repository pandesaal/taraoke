// Background clips behind a song with no video of its own, following the song's clock.
// The blurred cover shows until a clip can play, and stays if none can.
import { useEffect, useMemo, useRef, useState } from "react";
import type { BackgroundClip } from "../../../shared/backgrounds";
import { fetchBackgrounds, planBackground, type BackgroundSegment } from "../../songs/backgrounds";

// Clips are only seeked when this far off: they're decoration, not synced to the music.
const SEEK_MS = 1000;
const PAUSED_SEEK_MS = 250;

interface SongBackgroundProps {
	/** Picks the clips: the same seed plays the same ones. */
	seed: string;
	coverSrc?: string;
	/** The song's length, once known. */
	songMs: number | null;
	getTimeMs: () => number;
	playing: boolean;
	/** Playback speed of the song. */
	getRate?: () => number;
}

function show(video: HTMLVideoElement | null, segment: BackgroundSegment | undefined) {
	if (!video || !segment || video.dataset.src === segment.src) return;
	video.dataset.src = segment.src;
	video.src = segment.src;
}

export function SongBackground({ seed, coverSrc, songMs, getTimeMs, playing, getRate }: SongBackgroundProps) {
	const [clips, setClips] = useState<BackgroundClip[] | null>(null);
	useEffect(() => {
		let cancelled = false;
		void fetchBackgrounds().then((list) => !cancelled && setClips(list));
		return () => {
			cancelled = true;
		};
	}, []);
	const plan = useMemo(() => (clips && songMs ? planBackground(clips, seed, songMs) : []), [clips, seed, songMs]);

	// Two players take turns: one shows the current clip while the other loads the next.
	const first = useRef<HTMLVideoElement>(null);
	const second = useRef<HTMLVideoElement>(null);
	// Which player is visible, or -1 for the cover.
	const [visible, setVisible] = useState(-1);
	const rate = useRef(getRate);
	useEffect(() => {
		rate.current = getRate;
	}, [getRate]);

	useEffect(() => {
		if (plan.length === 0) return;
		let frame = 0;
		const tick = () => {
			const timeMs = Math.max(0, getTimeMs());
			let index = plan.findIndex((segment) => timeMs < segment.startMs + segment.durationMs);
			if (index < 0) index = plan.length - 1;
			const players = [first.current, second.current];
			const current = players[index % 2];
			const next = players[(index + 1) % 2];
			show(current, plan[index]);
			// The other player holds its last frame while it fades out, then loads the next clip.
			const fadedOut = next !== null && getComputedStyle(next).opacity === "0";
			if (fadedOut) show(next, plan[index + 1]);

			if (current) {
				const offsetMs = Math.min(timeMs - plan[index].startMs, plan[index].durationMs - 50);
				const driftMs = Math.abs(current.currentTime * 1000 - offsetMs);
				if (playing) {
					if (current.paused) void current.play().catch(() => {});
					current.playbackRate = rate.current?.() ?? 1;
				} else if (!current.paused) current.pause();
				if (!current.seeking && driftMs > (playing ? SEEK_MS : PAUSED_SEEK_MS)) current.currentTime = offsetMs / 1000;
			}
			if (next && next !== current && fadedOut) {
				if (!next.paused) next.pause();
				if (next.currentTime > 0 && !next.seeking && plan[index + 1]) next.currentTime = 0;
			}

			const ready = current !== null && current.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !current.error;
			const started = playing || timeMs > 0;
			setVisible(ready && started ? index % 2 : -1);
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [plan, getTimeMs, playing]);

	return (
		<div className="absolute inset-0 overflow-hidden">
			{coverSrc && (
				<img
					src={coverSrc}
					alt=""
					className="absolute inset-0 h-full w-full animate-cover-pan object-cover opacity-70 blur-2xl"
				/>
			)}
			{plan.length > 0 && (
				<>
					<video ref={first} muted playsInline preload="auto" className={clipClass(visible === 0)} />
					<video ref={second} muted playsInline preload="auto" className={clipClass(visible === 1)} />
				</>
			)}
		</div>
	);
}

const clipClass = (visible: boolean) =>
	`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${visible ? "opacity-100" : "opacity-0"}`;
