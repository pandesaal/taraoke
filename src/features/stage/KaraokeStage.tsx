import { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines, MicOff, Pause, Play, Upload } from "lucide-react";
import type { Song } from "../../songs/song";
import { LyricsDisplay } from "../lyrics/LyricsDisplay";
import { findCurrentLine, useLyrics } from "../lyrics/useLyrics";
import { usePitch } from "../pitch/usePitch";
import type { PitchListener } from "../pitch/pitchDetector";
import { useSongClock } from "../playback/useSongClock";
import type { PitchFrame } from "../scoring/score";
import BackButton from "../../components/BackButton";

// How far the video or backing track may drift from the song clock before it is re-synced.
const MAX_MEDIA_DRIFT_MS = 250;

interface KaraokeStageProps {
	song: Song;
	/** Receives the singer's pitch every frame while the song plays, e.g. for scoring. */
	onPitchFrame?: (frame: PitchFrame) => void;
	/**
	 * Called by the back button. Without it, the back button stops the song and
	 * returns to the start screen.
	 */
	onExit?: () => void;
}

export function KaraokeStage({ song, onPitchFrame, onExit }: KaraokeStageProps) {
	const videoRef = useRef<HTMLVideoElement>(null);
	const bgmRef = useRef<HTMLAudioElement>(null);
	const [started, setStarted] = useState(false);
	const [currentLine, setCurrentLine] = useState(-1);

	const lines = useLyrics(song.lrc);
	const clock = useSongClock();
	const { getTimeMs, playing } = clock;

	const handlePitch = useCallback<PitchListener>(
		(reading) => {
			if (!playing) return;
			onPitchFrame?.({ timeMs: getTimeMs(), frequency: reading?.frequency ?? null });
		},
		[playing, getTimeMs, onPitchFrame],
	);
	const mic = usePitch(handlePitch);

	// Follow the song clock: advance the lyrics and keep the video and music in sync.
	useEffect(() => {
		if (!playing) return;
		let frame = 0;
		const tick = () => {
			const timeMs = getTimeMs();
			setCurrentLine(findCurrentLine(lines, timeMs));

			for (const media of [videoRef.current, bgmRef.current]) {
				if (media && Math.abs(media.currentTime * 1000 - timeMs) > MAX_MEDIA_DRIFT_MS) {
					media.currentTime = timeMs / 1000;
				}
			}
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [playing, getTimeMs, lines]);

	const play = () => {
		clock.play();
		void videoRef.current?.play();
		void bgmRef.current?.play();
	};

	const pause = () => {
		clock.pause();
		videoRef.current?.pause();
		bgmRef.current?.pause();
	};

	const backToStart = () => {
		clock.reset();
		for (const media of [videoRef.current, bgmRef.current]) {
			if (!media) continue;
			media.pause();
			media.currentTime = 0;
		}
		mic.stop();
		setCurrentLine(-1);
		setStarted(false);
	};

	const start = () => {
		setStarted(true);
		play();
		// Starts from the same click, which browsers require for mic access.
		void mic.start();
	};

	return (
		<div className="fixed inset-0 overflow-hidden bg-black">
			{song.bgmSrc && <audio ref={bgmRef} src={song.bgmSrc} preload="auto" />}
			{song.videoSrc && (
				<video
					ref={videoRef}
					src={song.videoSrc}
					muted
					playsInline
					preload="auto"
					className="absolute inset-0 h-full w-full object-cover"
				/>
			)}

			<div className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/80 to-transparent" />

			<div className="absolute inset-x-0 bottom-[12%]">
				<LyricsDisplay lines={lines} currentLine={currentLine} />
			</div>

			{onExit ? (
				<BackButton pause={pause} onExit={onExit} />
			) : (
				// The start screen has nowhere to go back to, so only show it once the song has started.
				started && <BackButton onExit={backToStart} />
			)}

			{(mic.status === "denied" || mic.status === "error") && (
				<div className="absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-sm text-red-300">
					<MicOff size={16} />
					Mic unavailable, singing won't be scored
				</div>
			)}

			{started ? (
				<button
					type="button"
					onClick={playing ? pause : play}
					aria-label={playing ? "Pause" : "Play"}
					className="absolute top-4 right-4 cursor-pointer rounded-full bg-black/40 p-3 text-white/60 hover:bg-black/60 hover:text-white">
					{playing ? <Pause size={20} /> : <Play size={20} />}
				</button>
			) : (
				<div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-black/60 text-center">
					<div>
						<h1 className="text-4xl font-semibold md:text-6xl">{song.title}</h1>
						<p className="mt-2 text-lg text-white/60">{song.artist}</p>
					</div>
					<button
						type="button"
						onClick={start}
						className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-8 py-3 text-lg font-medium text-black hover:bg-white/90">
						<Play size={20} />
						Start singing
					</button>
					{/* Temporary shortcuts to the other pages, shown only on the default song. */}
					{!onExit && (
						<div className="flex flex-wrap justify-center gap-3">
							<a
								href="/upload"
								className="inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-2 text-white/80 hover:border-white hover:text-white">
								<Upload size={18} />
								Add a song
							</a>
							<a
								href="/pitch"
								className="inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-2 text-white/80 hover:border-white hover:text-white">
								<AudioLines size={18} />
								Pitch detector
							</a>
						</div>
					)}
				</div>
			)}
		</div>
	);
}
