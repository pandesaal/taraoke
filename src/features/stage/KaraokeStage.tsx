import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, MicOff, Pause, Play, Upload } from "lucide-react";
import type { Song } from "../../songs/song";
import { LyricsDisplay } from "../lyrics/LyricsDisplay";
import { findCurrentLine, useLyrics } from "../lyrics/useLyrics";
import { usePitch } from "../pitch/usePitch";
import { SILENCE_THRESHOLD, type PitchListener } from "../pitch/pitchDetector";
import { frequencyToMidi, midiToFrequency } from "../pitch/notes";
import { useSongClock } from "../playback/useSongClock";
import { notesForLyrics } from "../scoring/lyricNotes";
import { NoteLane } from "../scoring/NoteLane";
import { createLatencyEstimator } from "../scoring/latency";
import { createPitchTrail } from "../scoring/pitchTrail";
import { ScoreScreen } from "../scoring/ScoreScreen";
import { createScorer, type PitchFrame, type ScoreResult } from "../scoring/score";
import BackButton from "../../components/BackButton";

// How far the video may drift from the song clock before it is re-synced.
const MAX_MEDIA_DRIFT_MS = 250;
// The clock follows the backing track once they're further apart than this. Audio
// starts a little after play() and can stall to buffer; what's heard is the truth.
const CLOCK_SYNC_MS = 40;
// Assumed until the mic reports its latency: speaker plus mic delay.
const DEFAULT_INPUT_LATENCY_MS = 40;
const DEFAULT_TOTAL_LATENCY_MS = 120;
// Songs without a backing track or video end this long after their last lyric or note.
const SILENT_SONG_TAIL_MS = 4000;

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
	// const [liveScore, setLiveScore] = useState(0);
	// Set when the song ends; `result` is null for songs that can't be scored.
	const [finished, setFinished] = useState<{ result: ScoreResult | null } | null>(null);

	const lines = useLyrics(song.lrc, song.notes);
	const clock = useSongClock();
	const { getTimeMs, playing, sync } = clock;

	const notes = useMemo(() => notesForLyrics(song.notes ?? [], lines), [song.notes, lines]);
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
		const tick = () => {
			let timeMs = getTimeMs();
			const bgm = bgmRef.current;
			if (bgm && !bgm.paused && !bgm.ended && bgm.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
				const musicMs = bgm.currentTime * 1000;
				if (Math.abs(musicMs - timeMs) > CLOCK_SYNC_MS) {
					sync(musicMs);
					timeMs = musicMs;
				}
			}
			if (timeMs >= endMs()) {
				finish();
				return;
			}
			setCurrentLine(findCurrentLine(lines, getHeardMs()));
			// if (scorable) setLiveScore(scorer.result().score);

			// Without a playing backing track (e.g. after seeking or while it loads), media follows the clock.
			for (const media of [videoRef.current, bgmRef.current]) {
				if (media && Math.abs(media.currentTime * 1000 - timeMs) > MAX_MEDIA_DRIFT_MS) {
					media.currentTime = timeMs / 1000;
				}
			}
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [playing, getTimeMs, getHeardMs, sync, lines, endMs, finish, scorable, scorer]);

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

	const rewind = () => {
		clock.reset();
		for (const media of [videoRef.current, bgmRef.current]) {
			if (!media) continue;
			media.pause();
			media.currentTime = 0;
		}
		scorer.reset();
		trail.clear();
		// setLiveScore(0);
		setCurrentLine(-1);
		setFinished(null);
	};

	const backToStart = () => {
		rewind();
		mic.stop();
		setStarted(false);
	};

	const start = () => {
		setStarted(true);
		play();
		// Starts from the same click, which browsers require for mic access.
		void mic.start();
	};

	const replay = () => {
		rewind();
		start();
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

			{started && scorable && (
				<div className="absolute inset-x-0 top-20 h-[28%] border-y border-white/10 bg-black/45">
					<NoteLane notes={notes} scorer={scorer} getTimeMs={getHeardMs} trail={trail} />
				</div>
			)}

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

			{/* {started && scorable && (
				<div className="absolute top-4 right-20 rounded-full bg-black/40 px-4 py-2 font-mono text-2xl font-bold text-yellow-300 tabular-nums">
					{liveScore}
				</div>
			)} */}

			{finished && (
				<ScoreScreen
					title={song.title}
					result={finished.result}
					onReplay={replay}
					onExit={onExit ?? backToStart}
				/>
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
