import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MicOff, Pause, Play } from "lucide-react";
import type { Song } from "../../songs/song";
import { LyricsDisplay } from "../lyrics/LyricsDisplay";
import { SongBackground } from "./SongBackground";
import { setLyricProgress } from "../lyrics/lyricWipe";
import { findCurrentLine, LYRIC_LEAD_MS, useLyrics } from "../lyrics/useLyrics";
import { usePitch } from "../pitch/usePitch";
import { SILENCE_THRESHOLD, type PitchListener } from "../pitch/pitchDetector";
import { frequencyToMidi, midiToFrequency } from "../pitch/notes";
import { useSongClock } from "../playback/useSongClock";
import { addSkip, markPlayed, type Skips } from "../playback/skips";
import { formatTime } from "../../lib/format";
import { isSung, lineProgress, notesForLyrics } from "../scoring/lyricNotes";
import { NoteLane } from "../scoring/NoteLane";
import { createLatencyEstimator } from "../scoring/latency";
import { createPitchTrail } from "../scoring/pitchTrail";
import { FinalScore } from "../scoring/FinalScore";
import { createScorer, type PitchFrame, type ScoreResult } from "../scoring/score";
import BackButton from "../../components/BackButton";
import { overlayIconButton, primaryButton } from "../../components/styles";
import logo from "../../assets/logo.png";

// The video is nudged to stay this close to the music, and seeks past VIDEO_SEEK_MS.
const VIDEO_IN_SYNC_MS = 40;
const VIDEO_SEEK_MS = 300;
const MAX_VIDEO_NUDGE = 0.1;
// The clock follows the backing track once they're further apart than this.
const CLOCK_SYNC_MS = 40;
// The loading spinner only shows for stalls longer than this, not the moment audio takes to start.
const SHOW_BUFFERING_AFTER_MS = 400;
// Before the singing starts (and after long breaks), the first line shows this long before it's sung, with a countdown.
const COUNTDOWN_MS = 3000;
// Assumed until the mic reports its latency: speaker plus mic delay.
const DEFAULT_INPUT_LATENCY_MS = 40;
const DEFAULT_TOTAL_LATENCY_MS = 120;
// Songs without a backing track or video end this long after their last lyric or note.
const SILENT_SONG_TAIL_MS = 4000;
// Time moving forward by less than this between frames counts as played (more is a scrub).
const PLAYED_STEP_MS = 1000;
// A scrub stops this short of the end, so the song doesn't finish the moment it lands.
const SEEK_END_GAP_MS = 1000;
// Arrow keys on the bar jump this far.
const KEY_STEP_MS = 5000;

interface KaraokeStageProps {
	song: Song;
	/** Receives the singer's pitch every frame while the song plays, e.g. for scoring. */
	onPitchFrame?: (frame: PitchFrame) => void;
	/** Called by the back button and the score screen's Back, to leave the stage. */
	onExit: () => void;
}

export function KaraokeStage({ song, onPitchFrame, onExit }: KaraokeStageProps) {
	const videoRef = useRef<HTMLVideoElement>(null);
	const bgmRef = useRef<HTMLAudioElement>(null);
	// Updated every frame from the clock, without re-rendering.
	const lyricRef = useRef<HTMLParagraphElement>(null);
	const progressRef = useRef<HTMLDivElement>(null);
	const trackRef = useRef<HTMLDivElement>(null);
	const timeLabelRef = useRef<HTMLSpanElement>(null);
	// The fraction of the song being dragged to, while scrubbing.
	const drag = useRef<number | null>(null);
	// Stretches skipped by scrubbing; their notes aren't scored.
	const skips = useRef<Skips>([]);
	const [started, setStarted] = useState(false);
	const [currentLine, setCurrentLine] = useState(-1);
	const [showNextLine, setShowNextLine] = useState(false);
	/** 3, 2, 1 before singing starts, otherwise null. */
	const [countdown, setCountdown] = useState<number | null>(null);
	const [buffering, setBuffering] = useState(false);
	// Whether the music and video have loaded enough to play through without stopping.
	const [mediaReady, setMediaReady] = useState(false);
	// const [liveScore, setLiveScore] = useState(0);
	// Set when the song ends; `result` is null for songs that can't be scored.
	const [finished, setFinished] = useState<{ result: ScoreResult | null } | null>(null);

	const lines = useLyrics(song.lrc, song.notes);
	const clock = useSongClock();
	const { getTimeMs, playing, sync } = clock;
	// From the backing track, for the background clips.
	const [songMs, setSongMs] = useState<number | null>(null);

	const notes = useMemo(() => notesForLyrics(song.notes ?? [], lines), [song.notes, lines]);
	// Silence before the music, so the countdown fits before the first line.
	const leadInMs = useMemo(() => {
		const first = lines.find(isSung);
		return first ? Math.max(0, COUNTDOWN_MS - first.time) : 0;
	}, [lines]);
	const scorable = notes.length > 0;
	const scorer = useMemo(() => createScorer(notes), [notes]);
	// Updated every frame outside React state, so the note lane draws it without re-rendering.
	const trail = useMemo(() => createPitchTrail(), []);
	const latency = useMemo(() => createLatencyEstimator(notes, DEFAULT_TOTAL_LATENCY_MS), [notes]);

	const handlePitch = useCallback<PitchListener>(
		(reading, volume) => {
			if (!playing) return;
			const midi = reading && frequencyToMidi(reading.frequency);
			const clockMs = getTimeMs();
			latency.add(clockMs, midi);
			// When the singer actually sang this, on the song's timeline.
			const timeMs = clockMs - latency.totalMs();
			trail.add(timeMs, midi, volume > SILENCE_THRESHOLD);
			// Score the steadied pitch the ball shows, which holds through detector misses mid-note.
			const sung = trail.latestSung();
			const frequency =
				sung?.timeMs === timeMs && sung.midi !== null ? midiToFrequency(sung.midi) : null;
			const frame = { timeMs, frequency };
			scorer.addFrame(frame);
			onPitchFrame?.(frame);
		},
		[playing, getTimeMs, onPitchFrame, scorer, trail, latency],
	);
	const mic = usePitch(handlePitch);
	const micLatency = mic.latency;

	useEffect(() => {
		const reported = mic.status === "listening" ? micLatency() : null;
		if (reported) latency.setReported(reported.inputMs + reported.outputMs);
	}, [mic.status, micLatency, latency]);

	// The stage covers the page it's opened from; keep that page from scrolling underneath.
	useEffect(() => {
		const previous = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		return () => {
			document.body.style.overflow = previous;
		};
	}, []);

	// Only start once the music and video are loaded, so they start in sync.
	useEffect(() => {
		const media = [bgmRef.current, videoRef.current].filter(
			(element): element is HTMLMediaElement => element !== null,
		);
		const check = () => {
			// A file that fails to load shouldn't keep the song from starting.
			const ready = media.every(
				(element) => element.error !== null || element.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA,
			);
			if (ready) setMediaReady(true);
		};
		const events = ["canplaythrough", "error"];
		for (const element of media) for (const event of events) element.addEventListener(event, check);
		check();
		return () => {
			for (const element of media) for (const event of events) element.removeEventListener(event, check);
		};
	}, [song.bgmSrc, song.videoSrc]);

	/** Song time being heard right now: the clock minus the speaker latency. */
	const getHeardMs = useCallback(() => {
		const inputMs = micLatency()?.inputMs ?? DEFAULT_INPUT_LATENCY_MS;
		return getTimeMs() - Math.max(0, latency.totalMs() - inputMs);
	}, [getTimeMs, micLatency, latency]);

	const endMs = useCallback(() => {
				const media = song.bgmSrc ? bgmRef.current : song.videoSrc ? videoRef.current : null;
		if (media) return Number.isFinite(media.duration) ? media.duration * 1000 : Infinity;
		const lastLyric = lines[lines.length - 1]?.time ?? 0;
		const lastNote = notes[notes.length - 1]?.endMs ?? 0;
		return Math.max(lastLyric, lastNote) + SILENT_SONG_TAIL_MS;
	}, [song.bgmSrc, song.videoSrc, lines, notes]);

	/** Moves the bar to `fraction`, or (with null) just hides the drag label. */
	const showProgress = useCallback(
		(fraction: number | null) => {
			const label = timeLabelRef.current;
			if (label) {
				label.style.display = drag.current === null ? "none" : "block";
				if (drag.current !== null) {
					label.style.left = `${drag.current * 100}%`;
					label.textContent = formatTime(drag.current * endMs());
				}
			}
			if (fraction !== null) progressRef.current?.style.setProperty("width", `${fraction * 100}%`);
		},
		[endMs],
	);

	const finish = useCallback(() => {
		clock.pause();
		videoRef.current?.pause();
		bgmRef.current?.pause();
		mic.stop();
		setFinished({ result: scorable ? scorer.result() : null });
	}, [clock, mic, scorable, scorer]);

	// Follow the song clock: advance the lyrics and keep the video and music in sync.
	useEffect(() => {
		if (!playing) return;
		let frame = 0;
		let lastMs = getTimeMs();
		let stalledSince: number | null = null;
		let videoSeekStartedAt: number | null = null;
		let videoSeekMs = 150;
		const tick = () => {
			let timeMs = getTimeMs();
			const bgm = bgmRef.current;
			if (bgm && timeMs >= 0) {
				// The backing track is what's heard, so the clock follows it.
				if (bgm.paused && !bgm.ended) void bgm.play().catch(() => {});
				const musicMs = bgm.currentTime * 1000;
				const advancing =
					!bgm.paused && !bgm.seeking && bgm.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
				if (!advancing || Math.abs(musicMs - timeMs) > CLOCK_SYNC_MS) {
					sync(musicMs);
					timeMs = musicMs;
				}
				stalledSince = advancing || bgm.ended ? null : (stalledSince ?? performance.now());
			}
			setBuffering(stalledSince !== null && performance.now() - stalledSince > SHOW_BUFFERING_AFTER_MS);
			if (timeMs >= endMs()) {
				finish();
				return;
			}
			if (timeMs > lastMs && timeMs - lastMs < PLAYED_STEP_MS) {
				const played = markPlayed(skips.current, lastMs, timeMs);
				if (played !== skips.current) scorer.setSkipped((skips.current = played));
			}
			lastMs = timeMs;

			const lyricMs = getHeardMs() + LYRIC_LEAD_MS;
			const line = findCurrentLine(lines, lyricMs);
			let shown = line;
			let count: number | null = null;
			let showNext = true;
			if (line === -1 || !isSung(lines[line])) {
				// An intro or break: show the next line only once it's nearly time to sing it.
				const next = lines[line + 1];
				const untilNextMs = next ? next.time - lyricMs : Infinity;
				if (next && isSung(next) && untilNextMs <= COUNTDOWN_MS) {
					shown = line + 1;
					// Count down only when there's been room for all of it, not after short pauses.
					const breakStartMs = line === -1 ? -leadInMs : lines[line].time;
					if (next.time - breakStartMs >= COUNTDOWN_MS) count = Math.ceil(untilNextMs / 1000);
				} else {
					showNext = false;
				}
			}
			setCurrentLine(shown);
			setShowNextLine(showNext);
			setCountdown(count);
			setLyricProgress(lyricRef.current, lineProgress(lines, notes, shown, lyricMs));
			const songMs = endMs();
			showProgress(drag.current ?? (Number.isFinite(songMs) ? Math.max(0, timeMs) / songMs : 0));

			// The video follows the music, or the clock without a backing track.
			const video = videoRef.current;
			if (video && timeMs >= 0) {
				if (video.paused && !video.ended) void video.play().catch(() => {});
				if (!video.seeking && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
					if (videoSeekStartedAt !== null) {
						videoSeekMs = Math.min(2000, performance.now() - videoSeekStartedAt);
						videoSeekStartedAt = null;
					}
					const driftMs = video.currentTime * 1000 - timeMs;
					if (Math.abs(driftMs) > VIDEO_SEEK_MS) {
						video.currentTime = (timeMs + videoSeekMs) / 1000;
						videoSeekStartedAt = performance.now();
					} else {
						const nudge = Math.max(-MAX_VIDEO_NUDGE, Math.min(MAX_VIDEO_NUDGE, -driftMs / 1000));
						video.playbackRate = Math.abs(driftMs) < VIDEO_IN_SYNC_MS ? 1 : 1 + nudge;
					}
				}
			}
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [playing, getTimeMs, getHeardMs, sync, lines, notes, endMs, finish, leadInMs, scorer, showProgress]);

	const seekTo = (ms: number) => {
		const songMs = endMs();
		if (!Number.isFinite(songMs) || finished) return;
		const target = Math.max(0, Math.min(ms, songMs - SEEK_END_GAP_MS));
		const from = getTimeMs();
		if (target > from) scorer.setSkipped((skips.current = addSkip(skips.current, from, target)));
		for (const media of [bgmRef.current, videoRef.current]) {
			if (media) media.currentTime = target / 1000;
		}
		sync(target);
		showProgress(target / songMs);
	};

	const fractionAt = (clientX: number) => {
		const rect = trackRef.current?.getBoundingClientRect();
		return rect ? Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) : 0;
	};

	const play = () => {
		clock.play();
		// Media starts from the click where it can (browsers require one for sound), or from the clock once a lead-in is over.
		if (getTimeMs() >= 0) {
			void videoRef.current?.play();
			void bgmRef.current?.play();
		}
	};

	const pause = () => {
		clock.pause();
		videoRef.current?.pause();
		bgmRef.current?.pause();
	};

	const rewind = () => {
		clock.reset(-leadInMs);
		for (const media of [videoRef.current, bgmRef.current]) {
			if (!media) continue;
			media.pause();
			media.currentTime = 0;
		}
		scorer.reset();
		skips.current = [];
		trail.clear();
		// setLiveScore(0);
		setCurrentLine(-1);
		setShowNextLine(false);
		setCountdown(null);
		progressRef.current?.style.setProperty("width", "0%");
		setFinished(null);
	};


	const start = () => {
		setStarted(true);
		clock.reset(-leadInMs);
		const bgm = bgmRef.current;
		if (bgm && leadInMs > 0) {
			// Play silently within the click, so the music may start on its own after the lead-in.
			bgm.muted = true;
			void bgm
				.play()
				.then(() => {
					if (getTimeMs() < 0) {
						bgm.pause();
						bgm.currentTime = 0;
					}
				})
				.catch(() => {})
				.finally(() => (bgm.muted = false));
		}
		play();
		// Starts from the same click, which browsers require for mic access.
		void mic.start();
	};

	const replay = () => {
		rewind();
		start();
	};

	return (
		<div className="fixed inset-0 z-40 overflow-hidden bg-ink-900">
			{song.bgmSrc && (
				<audio
					ref={bgmRef}
					src={song.bgmSrc}
					preload="auto"
					onLoadedMetadata={(event) => setSongMs(event.currentTarget.duration * 1000)}
				/>
			)}
			{song.background && (
				<SongBackground seed={song.id} coverSrc={song.coverSrc} songMs={songMs} getTimeMs={getTimeMs} playing={playing} />
			)}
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

			{/* Darkens the top and bottom of the video so the note lane and lyrics stay readable. */}
			<div className="absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-ink/70 to-transparent" />
			<div className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-ink/90 via-ink/40 to-transparent" />

			{started && scorable && (
				<div className="absolute inset-x-0 top-20 h-[30%]">
					<NoteLane notes={notes} scorer={scorer} getTimeMs={getHeardMs} trail={trail} />
				</div>
			)}

			{started && (
				<div className="absolute inset-x-0 bottom-[16%] flex flex-col items-center gap-4">
					{countdown !== null && (
						<p
							key={countdown}
							aria-live="assertive"
							className="animate-pop-in font-display text-7xl leading-none text-brand [filter:drop-shadow(0_2px_8px_rgb(0_0_0/0.8))] md:text-9xl">
							{countdown}
						</p>
					)}
					<LyricsDisplay
						lines={lines}
						currentLine={currentLine}
						currentRef={lyricRef}
						showNext={showNextLine}
					/>
				</div>
			)}

			{started && buffering && (
				<div className="absolute top-16 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink/80 px-4 py-2 text-sm font-medium text-white/80 backdrop-blur">
					<Loader2 size={16} className="animate-spin" />
					Loading the song…
				</div>
			)}

			{started && (
				<div
					ref={trackRef}
					role="slider"
					tabIndex={0}
					aria-label="Song position"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={0}
					onPointerDown={(event) => {
						if (finished) return;
						event.currentTarget.setPointerCapture(event.pointerId);
						drag.current = fractionAt(event.clientX);
						showProgress(drag.current);
					}}
					onPointerMove={(event) => {
						if (drag.current === null) return;
						drag.current = fractionAt(event.clientX);
						showProgress(drag.current);
					}}
					onPointerUp={() => {
						if (drag.current !== null) seekTo(drag.current * endMs());
						drag.current = null;
						showProgress(null);
					}}
					onPointerCancel={() => {
						drag.current = null;
						showProgress(null);
					}}
					onKeyDown={(event) => {
						if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
						event.preventDefault();
						seekTo(getTimeMs() + (event.key === "ArrowRight" ? KEY_STEP_MS : -KEY_STEP_MS));
					}}
					className="group absolute inset-x-6 bottom-6 cursor-pointer touch-none py-2 outline-none md:inset-x-12">
					<div className="h-1 rounded-full bg-white/20 group-focus-visible:ring-2 group-focus-visible:ring-white">
						<div ref={progressRef} className="relative h-full w-0 rounded-full bg-brand">
							<div className="absolute top-1/2 right-0 size-3.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-orange shadow-md shadow-black/40 ring-2 ring-white transition-transform group-hover:scale-125" />
						</div>
					</div>
					<span
						ref={timeLabelRef}
						className="absolute bottom-full mb-1 hidden -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 font-mono text-xs text-white tabular-nums shadow"
					/>
				</div>
			)}

			<BackButton pause={pause} onExit={onExit} />

			{(mic.status === "denied" || mic.status === "error") && (
				<div className="absolute top-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink/80 px-4 py-2 text-sm font-medium text-pink backdrop-blur">
					<MicOff size={16} />
					Mic unavailable, singing won't be scored
				</div>
			)}

			{/* {started && scorable && (
				<div className="absolute top-4 right-20 rounded-full bg-black/40 px-4 py-2 font-mono text-2xl font-bold text-yellow-300 tabular-nums">
					{liveScore}
				</div>
			)} */}

			{finished && (
				<FinalScore song={song} result={finished.result} onReplay={replay} onExit={onExit} />
			)}

			{started ? (
				<button
					type="button"
					onClick={playing ? pause : play}
					aria-label={playing ? "Pause" : "Play"}
					className={`absolute top-4 right-4 ${overlayIconButton}`}>
					{playing ? <Pause size={20} /> : <Play size={20} />}
				</button>
			) : (
				<div className="absolute inset-0 flex flex-col bg-ink/85 backdrop-blur-sm">
					<div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-12 text-center">
						<img
							src={logo}
							alt=""
							className="size-28 animate-pop-in rounded-[1.75rem] shadow-2xl shadow-pink/30 md:size-36 md:rounded-[2.25rem]"
						/>
						<div>
							<p className="text-sm font-semibold tracking-[0.3em] text-orange uppercase">Up next</p>
							<h1 className="mt-2 text-5xl md:text-7xl">{song.title}</h1>
							<p className="mt-2 text-xl text-white/60">{song.artist}</p>
						</div>
						<button
							type="button"
							onClick={start}
							disabled={!mediaReady}
							className={`${primaryButton} px-10 py-3.5 text-xl disabled:cursor-wait`}>
							{mediaReady ? (
								<Play size={22} fill="currentColor" />
							) : (
								<Loader2 size={22} className="animate-spin" />
							)}
							{mediaReady ? "Start singing" : "Loading the song…"}
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
