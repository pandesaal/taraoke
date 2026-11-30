// The Host Display's karaoke stage.
import { useCallback, useEffect, useMemo, useRef, useState, type Ref } from "react";
import { Camera, Crown, Loader2, Play, RotateCcw, SkipForward, VideoOff, Volume2 } from "lucide-react";
import { useCamera } from "../highlights/camera";
import { CameraPreview } from "../highlights/CameraPreview";
import { uploadClip, usePartyClips } from "../highlights/highlightsApi";
import { HighlightReel } from "../highlights/HighlightReel";
import type { HighlightClip } from "../../../shared/highlights";
import { trackUpload, usePendingUploads } from "../highlights/uploads";
import { presetMoments } from "../highlights/moments";
import { useMomentRecorder } from "../highlights/useMomentRecorder";
import { useHypeDetector } from "../highlights/useHypeDetector";
import { DEFAULT_HOST_OUTPUT_MS, keyShift, type PlaybackStatus, type QueueItem, type RoomState, type SingerUpdate } from "../../../shared/events";
import { primaryButton, secondaryButton } from "../../components/styles";
import { mediaGate } from "./mediaGate";
import { takePreparedSong, usePrefetchNext } from "./usePrefetchNext";
import { stageDebug } from "./stageDebug";
import { StageDebugPanel } from "./StageDebugPanel";
import { toPlayableSong } from "../../songs/library";
import type { Song } from "../../songs/song";
import { LyricsDisplay } from "../lyrics/LyricsDisplay";
import { SongBackground } from "../stage/SongBackground";
import { setLyricProgress } from "../lyrics/lyricWipe";
import { findCurrentLine, LYRIC_LEAD_MS, useLyrics } from "../lyrics/useLyrics";
import { midiToFrequency } from "../pitch/notes";
import { applyBgmEffects, bgmNeedsUnlock, unlockBgm } from "../playback/bgmEffects";
import { KeyStepper } from "../audio/AudioSettings";
import { useQueue } from "../queue/useQueue";
import { useSongClock } from "../playback/useSongClock";
import { isSung, lineProgress, notesForLyrics, shiftNotes } from "../scoring/lyricNotes";
import { NoteLane, type LaneSinger } from "../scoring/NoteLane";
import { createReceivedTrail, type PitchTrail } from "../scoring/pitchTrail";
import { readUpdatePoints } from "../scoring/singerPoints";
import { createScorer } from "../scoring/score";
import { JoinQr } from "../lobby/JoinQr";
import { HowToPlay } from "./HowToPlay";
import { PlayerIcon } from "../lobby/ui";
import { useLobby, useSingerUpdates } from "../lobby/useLobby";
import { joinUrl } from "../../lib/device";
import { playbackTimeMs, serverNow } from "../../lib/serverClock";
import { onHostCommand, onHostSeek } from "./hostCommands";
import { addSkip, markPlayed, type Skips } from "../playback/skips";
import { SongCover } from "../../components/SongCover";
import { partySummary, teamScore } from "../../../shared/standings";
import { useCountUp } from "../scoring/useCountUp";
import { Leaderboard, TeamMeter } from "../scores/Standings";
import { scoreboardRows } from "../scores/scoreboard";
import { useParts } from "../parts/useParts";
import { ReactionLayer } from "../reactions/ReactionLayer";
import { PartSinger, WhosSinging } from "../parts/WhosSinging";
import { ALL, nextTurn } from "../parts/parts";
import { NextTurnBanner } from "./NextTurnBanner";
import { QuizStage } from "../quiz/QuizStage";

// See KaraokeStage for what these do; the host keeps media in sync the same way.
const VIDEO_IN_SYNC_MS = 40;
const VIDEO_SEEK_MS = 300;
const MAX_VIDEO_NUDGE = 0.1;
const CLOCK_SYNC_MS = 40;
const SHOW_BUFFERING_AFTER_MS = 400;
const COUNTDOWN_MS = 3000;
const SILENT_SONG_TAIL_MS = 4000;
// Playback is re-reported this often while playing, so devices correct any drift.
const HEARTBEAT_MS = 2000;
// "Who's singing?" stays up this long, then the song starts on its own.
const AUTO_START_S = 15;
// The results stay up this long before the next song comes on.
const RESULTS_MS = 12_000;
// After the reel's last clip, before the next song.
const AFTER_REEL_MS = 3000;
// The scoreboard redraws this often, rather than on every singer update.
const SCOREBOARD_REFRESH_MS = 250;
// The team score counts up this long on the results.
const REVEAL_MS = 2500;
// How long to wait for Web Audio to start before asking for a click.
const UNLOCK_CHECK_MS = 600;
// Time moving forward by less than this between frames counts as played (more is a scrub).
const PLAYED_STEP_MS = 1000;
// A scrub stops this short of the end, so the song doesn't finish the moment it lands.
const SEEK_END_GAP_MS = 1000;
// How often loading is rechecked, for the timeout.
const LOAD_CHECK_MS = 500;
// How long "Video couldn't load" stays up.
const VIDEO_NOTICE_MS = 6000;
// Debug log (?debug): frame gaps and clock jumps bigger than these are logged; stats this often.
const DEBUG_GAP_MS = 100;
const DEBUG_JUMP_MS = 100;
const DEBUG_STATS_MS = 5000;
const DEBUG_MEDIA_EVENTS = ["waiting", "stalled", "playing", "pause", "seeking", "seeked", "ratechange", "error", "emptied"];
// Phones' readings arrive a little late here, so the pitch ball waits longer before hiding.
const HOST_BALL_HOLD_MS = 500;

type LiveSinger = SingerUpdate & { receivedAt: number };

/** Loads the song on stage (finding its notes first if they're outdated) and plays it. */
export function HostStage({ containerRef, onStart }: { containerRef?: Ref<HTMLDivElement>; onStart?: () => void }) {
	const { room } = useLobby();
	// On for the whole party while highlights are, so it's ready for each chorus.
	const camera = useCamera(Boolean(room?.highlights));
	usePrefetchNext(room);
	const item = room?.current ?? null;
	const [loaded, setLoaded] = useState<{ itemId: string; song: Song } | null>(null);
	const [failed, setFailed] = useState<{ itemId: string; message: string } | null>(null);
	const error = failed && failed.itemId === item?.id ? failed.message : null;

	// Keyed on the ids: the room state (and so `item`) is a new object on every update.
	const itemId = item?.id;
	const songId = item?.songId;
	useEffect(() => {
		if (!itemId || !songId) return;
		let cancelled = false;
		// Notes are found here once, so phones never have to.
		takePreparedSong(songId).then(
			(stored) => !cancelled && setLoaded({ itemId, song: toPlayableSong(stored) }),
			(err) => !cancelled && setFailed({ itemId, message: err instanceof Error ? err.message : String(err) }),
		);
		return () => {
			cancelled = true;
		};
	}, [itemId, songId]);

	return (
		<div ref={containerRef} className="relative h-full w-full overflow-hidden bg-ink-900">
			{room && <ReactionLayer room={room} />}
			{stageDebug && <StageDebugPanel log={stageDebug} />}
			{room?.quiz && <QuizStage room={room} quiz={room.quiz} />}
			{!room || !item ? (
				room && <IdleStage room={room} />
			) : loaded?.itemId === item.id ? (
				<SongStage key={item.id} item={item} song={loaded.song} room={room} camera={camera.stream} onStart={onStart} />
			) : (
				<div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
					{error ? (
						<p className="text-pink">
							Couldn't load "{item.title}": {error}
						</p>
					) : (
						<>
							<Loader2 size={36} className="animate-spin text-orange" />
							<p className="text-xl">Getting "{item.title}" ready…</p>
						</>
					)}
				</div>
			)}
		</div>
	);
}

/** Nothing on stage: invite people to join and queue songs (or start the next one, after a Stop). */
function IdleStage({ room }: { room: RoomState }) {
	const { skip } = useQueue();
	const next = room.queue[0];
	return (
		<div className="flex h-full flex-col items-center justify-center gap-8 overflow-y-auto p-6 text-center md:flex-row md:gap-12">
			<div className="flex flex-col items-center gap-6">
				<div>
					<h2 className="mt-2 text-4xl md:text-5xl">{room.name}</h2>
					<p className="text-sm font-semibold tracking-[0.3em] text-orange uppercase">
						Scan to join the party
					</p>
				</div>
				<JoinQr url={joinUrl(room.pin)} pin={room.pin} size={220} />
				{next ? (
					<button type="button" onClick={skip} className={primaryButton}>
						<Play size={18} fill="currentColor" /> Play next: {next.title}
					</button>
				) : (
					<p className="text-white/60">Add songs from your phone or from Discover to start singing.</p>
				)}
				{room.online && (
					<p className="max-w-md text-sm text-white/60">
						Online party: everyone hears the song on their own phone, so friends can join from anywhere.
					</p>
				)}
			</div>
			<HowToPlay size="panel" />
		</div>
	);
}

interface SongStageProps {
	item: QueueItem;
	song: Song;
	room: RoomState;
	/** Records highlights when there is one. */
	camera: MediaStream | null;
	/** Called on the Start click, before the song starts (fullscreen needs a click). */
	onStart?: () => void;
}

function SongStage({ item, song, room, camera, onStart }: SongStageProps) {
	const { socket, session } = useLobby();
	const videoRef = useRef<HTMLVideoElement>(null);
	const bgmRef = useRef<HTMLAudioElement>(null);
	const lyricRef = useRef<HTMLParagraphElement>(null);
	// Reloaded mid-song: resume from the server's playback.
	const [resume] = useState(() => {
		const playback = room.current?.id === item.id ? room.playback : null;
		return playback && playback.attempt > 0 && ["playing", "paused", "finished"].includes(playback.status) ? playback : null;
	});
	const [status, setStatus] = useState<PlaybackStatus>(resume?.status === "finished" ? "finished" : "loading");
	const [currentLine, setCurrentLine] = useState(-1);
	const [showNextLine, setShowNextLine] = useState(false);
	const [countdown, setCountdown] = useState<number | null>(null);
	const [buffering, setBuffering] = useState(false);
	const [needsClick, setNeedsClick] = useState(false);
	const [autoStartIn, setAutoStartIn] = useState(AUTO_START_S);
	// Guess the Song is on: the song waits.
	const quizOn = room.quiz !== null;

	const lines = useLyrics(song.lrc, song.notes);
	// Its functions are stable; the object around them isn't, so it's never a dependency.
	const {
		getTimeMs,
		playing,
		sync,
		play: playClock,
		pause: pauseClock,
		reset: resetClock,
		setRate,
	} = useSongClock();
	// Key, tuning and speed only change between songs (the server enforces it).
	const shift = keyShift(room.audio);
	const speed = useRef(room.audio.speed);
	const getSpeed = useCallback(() => speed.current, []);
	// From the backing track, for the background clips.
	const [songMs, setSongMs] = useState<number | null>(null);
	useEffect(() => {
		speed.current = room.audio.speed;
	}, [room.audio.speed]);
	// Read each frame, so a ref keeps the render loop from restarting.
	const nudge = useRef(room.lyricsNudgeMs ?? 0);
	useEffect(() => {
		nudge.current = room.lyricsNudgeMs ?? 0;
	}, [room.lyricsNudgeMs]);
	// The speakers' delay: lyrics and notes follow what the room hears, not what's been sent to the speakers.
	const outputMs = useRef(room.hostOutputMs ?? DEFAULT_HOST_OUTPUT_MS);
	useEffect(() => {
		outputMs.current = room.hostOutputMs ?? DEFAULT_HOST_OUTPUT_MS;
	}, [room.hostOutputMs]);
	const getHeardMs = useCallback(() => getTimeMs() - outputMs.current, [getTimeMs]);
	const notes = useMemo(() => shiftNotes(notesForLyrics(song.notes ?? [], lines), shift), [song.notes, lines, shift]);
	const parts = useParts(lines, room, item.id);
	// Handoffs are only worth calling out with two or more singers.
	const turnParts = useMemo(
		() => (parts && new Set(parts.filter((p) => p && p !== ALL)).size >= 2 ? parts : null),
		[parts],
	);
	const [upNext, setUpNext] = useState<{ part: string; seconds: number } | null>(null);
	const moments = useMemo(() => presetMoments(lines), [lines]);
	const leadInMs = useMemo(() => {
		const first = lines.find(isSung);
		return first ? Math.max(0, COUNTDOWN_MS - first.time) : 0;
	}, [lines]);
	// Fed with every singer's pitch, so notes light up when anyone hits them.
	const scorer = useMemo(() => createScorer(notes), [notes]);
	// Each singer's pitch line and the octave their phone draws it in, by player id.
	const trails = useRef(new Map<string, PitchTrail>());
	const shifts = useRef(new Map<string, number>());
	const players = useRef(room.players);
	useEffect(() => {
		players.current = room.players;
	}, [room.players]);
	const laneSingers = useCallback(
		(): LaneSinger[] =>
			[...trails.current].flatMap(([id, trail]) => {
				const player = players.current.find((p) => p.id === id);
				if (!player) return [];
				// Older phones don't send their shift; the lane then picks its own.
				const shift = shifts.current.get(id);
				return [{ id, trail, color: player.color, octaveShift: shift === undefined ? undefined : () => shift }];
			}),
		[],
	);

	const endMs = useCallback(() => {
		const media = song.bgmSrc
			? bgmRef.current
			: song.videoSrc
				? videoRef.current
				: null;
		if (media) return Number.isFinite(media.duration) ? media.duration * 1000 : Infinity;
		const lastLyric = lines[lines.length - 1]?.time ?? 0;
		const lastNote = notes[notes.length - 1]?.endMs ?? 0;
		return Math.max(lastLyric, lastNote) + SILENT_SONG_TAIL_MS;
	}, [song.bgmSrc, song.videoSrc, lines, notes]);

	// Live singers, from their phones (see onSinger below).
	const live = useRef(new Map<string, LiveSinger>());
	// Goes up on every (re)start; phones reset their scores when it changes.
	const attempt = useRef(resume?.attempt ?? 0);
	// Stretches skipped by scrubbing; phones leave their notes out of the score.
	const skips = useRef<Skips>(resume?.skipped ?? []);
	useEffect(() => scorer.setSkipped(skips.current), [scorer]);

	const report = useCallback(
		(next: PlaybackStatus) => {
			const duration = endMs();
			socket.emit("playback:report", {
				status: next,
				positionMs: getTimeMs(),
				at: serverNow(),
				rate: speed.current,
				durationMs: Number.isFinite(duration) ? duration : null,
				attempt: attempt.current,
				skipped: skips.current,
			});
		},
		[socket, getTimeMs, endMs],
	);

	const changeStatus = useCallback(
		(next: PlaybackStatus) => {
			setStatus(next);
			report(next);
		},
		[report],
	);

	// Debug log: what the music and video players do (buffering, seeks, errors).
	useEffect(() => {
		if (!stageDebug) return;
		const log = stageDebug;
		const players = [
			["bgm", bgmRef.current],
			["video", videoRef.current],
		] as const;
		const offs = players.flatMap(([name, element]) =>
			element
				? DEBUG_MEDIA_EVENTS.map((event) => {
						const onEvent = () =>
							log.add("media", {
								el: name,
								event,
								atMs: Math.round(element.currentTime * 1000),
								readyState: element.readyState,
								error: element.error?.code ?? null,
							});
						element.addEventListener(event, onEvent);
						return () => element.removeEventListener(event, onEvent);
					})
				: [],
		);
		return () => offs.forEach((off) => off());
	}, [song.bgmSrc, song.videoSrc]);

	// Ready once the backing track can play through; the video catches up on its own.
	const [loadFailed, setLoadFailed] = useState(false);
	// Goes up with each "Try again", restarting the wait.
	const [loadTry, setLoadTry] = useState(0);
	useEffect(() => {
		const primary = bgmRef.current ?? videoRef.current;
		const startedAt = performance.now();
		let timer = 0;
		const check = () => {
			const state = primary && { readyState: primary.readyState, error: primary.error !== null };
			const gate = mediaGate(state, performance.now() - startedAt);
			if (gate === "ready") setStatus((current) => (current === "loading" ? "ready" : current));
			setLoadFailed(gate === "failed");
			if (gate !== "loading") window.clearInterval(timer);
		};
		timer = window.setInterval(check, LOAD_CHECK_MS);
		for (const event of ["canplaythrough", "error"]) primary?.addEventListener(event, check);
		check();
		return () => {
			window.clearInterval(timer);
			for (const event of ["canplaythrough", "error"]) primary?.removeEventListener(event, check);
		};
	}, [song.bgmSrc, song.videoSrc, loadTry]);
	const retryLoad = useCallback(() => {
		(bgmRef.current ?? videoRef.current)?.load();
		setLoadTry((n) => n + 1);
	}, []);

	// The video fades in once it plays; until then the cover shows.
	const [videoShown, setVideoShown] = useState(false);
	const [videoFailed, setVideoFailed] = useState(false);
	useEffect(() => {
		if (!videoFailed) return;
		const timer = window.setTimeout(() => setVideoFailed(false), VIDEO_NOTICE_MS);
		return () => window.clearTimeout(timer);
	}, [videoFailed]);

	useEffect(() => {
		const bgm = bgmRef.current;
		if (bgm) applyBgmEffects(bgm, shift, room.audio.volume);
	}, [shift, room.audio.volume]);

	// Tell everyone once it's ready to start.
	useEffect(() => {
		if (status === "ready" && !resume) report("ready");
	}, [status, resume, report]);

	const playMedia = useCallback(() => {
		const onError = (err: unknown) => {
			// The browser wants a click on this page before it plays sound.
			if (err instanceof DOMException && err.name === "NotAllowedError") setNeedsClick(true);
		};
		if (getTimeMs() >= 0) {
			videoRef.current?.play().catch(() => {});
			bgmRef.current?.play().catch(onError);
		}
		// A key change routes the music through Web Audio, which may need a click to start.
		const bgm = bgmRef.current;
		void unlockBgm();
		window.setTimeout(() => bgm && bgmNeedsUnlock(bgm) && setNeedsClick(true), UNLOCK_CHECK_MS);
	}, [getTimeMs]);

	const play = useCallback(() => {
		setRate(speed.current);
		if (bgmRef.current) {
			bgmRef.current.preservesPitch = true;
			bgmRef.current.playbackRate = speed.current;
		}
		playClock();
		playMedia();
		changeStatus("playing");
	}, [setRate, playClock, playMedia, changeStatus]);

	const pause = useCallback(() => {
		pauseClock();
		videoRef.current?.pause();
		bgmRef.current?.pause();
		changeStatus("paused");
	}, [pauseClock, changeStatus]);

	const start = useCallback(() => {
		stageDebug?.add("start", {
			song: item.title,
			songId: item.songId,
			lines: lines.length,
			notes: notes.length,
			leadInMs,
			network: (navigator as { connection?: { effectiveType?: string; rtt?: number } }).connection ?? null,
			userAgent: navigator.userAgent,
		});
		// A fresh attempt: everyone's score for this song starts over.
		attempt.current += 1;
		skips.current = [];
		live.current.clear();
		resetClock(-leadInMs);
		scorer.reset();
		trails.current.clear();
		shifts.current.clear();
		for (const media of [videoRef.current, bgmRef.current]) {
			if (!media) continue;
			media.pause();
			media.currentTime = 0;
		}
		const bgm = bgmRef.current;
		if (bgm && leadInMs > 0) {
			// Unlocks sound within the click, so the music can start on its own after the lead-in.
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
	}, [resetClock, leadInMs, scorer, getTimeMs, play, item.title, item.songId, lines.length, notes.length]);

	const finish = useCallback(() => {
		pauseClock();
		videoRef.current?.pause();
		bgmRef.current?.pause();
		setCountdown(null);
		changeStatus("finished");
	}, [pauseClock, changeStatus]);

	// Commands from anyone in the party.
	useEffect(() => {
		const onCommand = (command: "play" | "pause" | "restart") => {
			stageDebug?.add("command", { command, status });
			if (quizOn && command !== "pause") return;
			if (command === "restart") start();
			else if (command === "pause" && status === "playing") pause();
			else if (command === "play" && status === "ready") start();
			else if (command === "play" && status === "paused") play();
		};
		socket.on("playback:command", onCommand);
		const offLocal = onHostCommand(onCommand);
		return () => {
			socket.off("playback:command", onCommand);
			offLocal();
		};
	}, [socket, status, start, pause, play, quizOn]);

	const resumed = useRef(false);
	useEffect(() => {
		if (status !== "ready" || !resume || resumed.current) return;
		const timer = window.setTimeout(() => {
			resumed.current = true;
			const timeMs = playbackTimeMs(resume);
			resetClock(timeMs);
			for (const media of [videoRef.current, bgmRef.current]) if (media) media.currentTime = Math.max(0, timeMs) / 1000;
			if (resume.status === "playing") play();
			else changeStatus("paused");
		}, 0);
		return () => window.clearTimeout(timer);
	}, [status, resume, resetClock, play, changeStatus]);

	// Starts on its own after a moment, so the party keeps moving.
	useEffect(() => {
		if (status !== "ready" || resume || quizOn) return;
		const deadline = performance.now() + AUTO_START_S * 1000;
		const timer = window.setInterval(() => {
			const left = Math.ceil((deadline - performance.now()) / 1000);
			setAutoStartIn(left);
			if (left <= 0) {
				window.clearInterval(timer);
				start();
			}
		}, 250);
		return () => window.clearInterval(timer);
	}, [status, resume, start, quizOn]);

	// Keeps everyone's clocks on the host's.
	useEffect(() => {
		if (status !== "playing") return;
		const timer = window.setInterval(() => report("playing"), HEARTBEAT_MS);
		return () => window.clearInterval(timer);
	}, [status, report]);


	// Singers with their mic on (or who sang), as of the last scoreboard refresh.
	const [liveSingers, setLiveSingers] = useState<LiveSinger[]>([]);
	const [scoreNow, setScoreNow] = useState(0);
	// For the debug log: singer updates and points since its last stats line, and the last line logged.
	const debugCounts = useRef({ updates: 0, points: 0 });
	const debugLine = useRef(-2);
	const onSinger = useCallback(
		(update: SingerUpdate) => {
			if (update.queueItemId !== item.id) return;
			debugCounts.current.updates++;
			debugCounts.current.points += update.points?.length ?? 1;
			live.current.set(update.playerId, { ...update, receivedAt: performance.now() });
			// Drawn as the phone smoothed it, every point, in the phone's octave.
			let trail = trails.current.get(update.playerId);
			if (!trail) trails.current.set(update.playerId, (trail = createReceivedTrail()));
			for (const [timeMs, midi] of readUpdatePoints(update)) {
				trail.add(timeMs, midi, midi !== null);
				scorer.addFrame({ timeMs, frequency: midi === null ? null : midiToFrequency(midi) });
			}
			if (update.octaveShift !== undefined) shifts.current.set(update.playerId, update.octaveShift);
		},
		[item.id, scorer],
	);
	useSingerUpdates(onSinger);
	useEffect(() => {
		const timer = window.setInterval(() => {
			setScoreNow(performance.now());
			setLiveSingers([...live.current.values()].filter((s) => s.micOn || s.sang));
		}, SCOREBOARD_REFRESH_MS);
		return () => window.clearInterval(timer);
	}, []);

	const showLyricsAt = useCallback(
		(clockMs: number) => {
			const timeMs = clockMs - outputMs.current + LYRIC_LEAD_MS - nudge.current;
			const line = findCurrentLine(lines, timeMs);
			if (stageDebug && line !== debugLine.current) {
				// Anything but the next line means a seek or skip, so its lateness isn't lag.
				const jump = line !== debugLine.current + 1;
				debugLine.current = line;
				const bgm = bgmRef.current;
				stageDebug.add("line", {
					line,
					jump,
					lineMs: lines[line]?.time ?? null,
					// How long after its time the line came up (about one frame when all is well).
					lateMs: line >= 0 ? Math.round(timeMs - lines[line].time) : null,
					clockMs: Math.round(clockMs),
					musicMs: bgm ? Math.round(bgm.currentTime * 1000) : null,
					text: lines[line]?.text.slice(0, 32) ?? "",
				});
			}
			let shown = line;
			let count: number | null = null;
			let showNext = true;
			if (line === -1 || !isSung(lines[line])) {
				const next = lines[line + 1];
				const untilNextMs = next ? next.time - timeMs : Infinity;
				if (next && isSung(next) && untilNextMs <= COUNTDOWN_MS) {
					shown = line + 1;
					const breakStartMs = line === -1 ? -leadInMs : lines[line].time;
					if (next.time - breakStartMs >= COUNTDOWN_MS) count = Math.ceil(untilNextMs / 1000);
				} else {
					showNext = false;
				}
			}
			setCurrentLine(shown);
			setShowNextLine(showNext);
			setCountdown(count);
			const turn = turnParts && nextTurn(lines, turnParts, timeMs);
			const seconds = turn ? Math.ceil(turn.inMs / 1000) : 0;
			// Same text, same object, so React skips the re-render.
			setUpNext((prev) =>
				!turn ? null : prev?.part === turn.part && prev.seconds === seconds ? prev : { part: turn.part, seconds },
			);
			setLyricProgress(lyricRef.current, lineProgress(lines, notes, shown, timeMs));
		},
		[lines, notes, leadInMs, turnParts],
	);

	// Follow the song clock: advance the lyrics and keep the video and music in sync.
	useEffect(() => {
		if (!playing) return;
		let frame = 0;
		let lastMs = getTimeMs();
		let stalledSince: number | null = null;
		let videoSeekStartedAt: number | null = null;
		let videoSeekMs = 150;
		let lastFrameAt = performance.now();
		let statsFrom = lastFrameAt;
		let frames = 0;
		let maxGapMs = 0;
		const tick = () => {
			if (stageDebug) {
				const frameAt = performance.now();
				const gapMs = frameAt - lastFrameAt;
				if (gapMs > DEBUG_GAP_MS) stageDebug.add("gap", { ms: Math.round(gapMs) });
				maxGapMs = Math.max(maxGapMs, gapMs);
				lastFrameAt = frameAt;
				frames++;
				if (frameAt - statsFrom >= DEBUG_STATS_MS) {
					const seconds = (frameAt - statsFrom) / 1000;
					const counts = debugCounts.current;
					stageDebug.add("stats", {
						fps: Math.round(frames / seconds),
						maxGapMs: Math.round(maxGapMs),
						updatesPerS: Math.round(counts.updates / seconds),
						pointsPerS: Math.round(counts.points / seconds),
					});
					debugCounts.current = { updates: 0, points: 0 };
					statsFrom = frameAt;
					frames = 0;
					maxGapMs = 0;
				}
			}
			let timeMs = getTimeMs();
			const bgm = bgmRef.current;
			if (bgm && timeMs >= 0) {
				if (bgm.paused && !bgm.ended) void bgm.play().catch(() => {});
				const musicMs = bgm.currentTime * 1000;
				const advancing =
					!bgm.paused && !bgm.seeking && bgm.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
				if (!advancing || Math.abs(musicMs - timeMs) > CLOCK_SYNC_MS) {
					if (stageDebug && Math.abs(musicMs - timeMs) > DEBUG_JUMP_MS)
						stageDebug.add("resync", { clockMs: Math.round(timeMs), musicMs: Math.round(musicMs), advancing, readyState: bgm.readyState });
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

			showLyricsAt(timeMs);
			if (timeMs > lastMs && timeMs - lastMs < PLAYED_STEP_MS) {
				const played = markPlayed(skips.current, lastMs, timeMs);
				if (played !== skips.current) scorer.setSkipped((skips.current = played));
			}
			lastMs = timeMs;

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
						stageDebug?.add("videoSeek", { driftMs: Math.round(driftMs), toMs: Math.round(timeMs + videoSeekMs) });
						video.currentTime = (timeMs + videoSeekMs) / 1000;
						videoSeekStartedAt = performance.now();
					} else {
						const nudge = Math.max(-MAX_VIDEO_NUDGE, Math.min(MAX_VIDEO_NUDGE, -driftMs / 1000));
						video.playbackRate = speed.current * (Math.abs(driftMs) < VIDEO_IN_SYNC_MS ? 1 : 1 + nudge);
					}
				}
			}
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [playing, getTimeMs, sync, endMs, finish, showLyricsAt, scorer]);

	const seekTo = useCallback(
		(ms: number) => {
			if (status !== "playing" && status !== "paused") return;
			const target = Math.max(0, Math.min(ms, endMs() - SEEK_END_GAP_MS));
			const from = getTimeMs();
			stageDebug?.add("seek", { fromMs: Math.round(from), toMs: Math.round(target) });
			if (target > from) scorer.setSkipped((skips.current = addSkip(skips.current, from, target)));
			for (const media of [bgmRef.current, videoRef.current]) {
				if (media) media.currentTime = target / 1000;
			}
			sync(target);
			showLyricsAt(target);
			report(status);
		},
		[status, endMs, getTimeMs, scorer, sync, showLyricsAt, report],
	);
	useEffect(() => {
		socket.on("playback:seek", seekTo);
		const offLocal = onHostSeek(seekTo);
		return () => {
			socket.off("playback:seek", seekTo);
			offLocal();
		};
	}, [socket, seekTo]);

	const started = status === "playing" || status === "paused" || status === "finished";
	// Clips go straight to the server; this screen never keeps them.
	const saveClip = useCallback(
		(clip: { startMs: number; endMs: number; kind: "preset" | "hype"; attempt: number }, video: Blob) => {
			if (session) void trackUpload(item.id, uploadClip(session, { queueItemId: item.id, songTitle: item.title, ...clip }, video));
		},
		[session, item.id, item.title],
	);
	// This try's clips, for the reel on the results.
	const attemptNow = room.playback?.attempt ?? 0;
	const partyClips = usePartyClips();
	const songClips = useMemo(
		() => partyClips.filter((c) => c.queueItemId === item.id && c.attempt === attemptNow),
		[partyClips, item.id, attemptNow],
	);
	const uploading = usePendingUploads(item.id);
	const getLiveSingers = useCallback(() => [...live.current.values()], []);
	const [reelDone, setReelDone] = useState(false);
	const hasReel = songClips.length > 0 || uploading > 0;

	// After the results (and the reel, if there is one), the next song comes up.
	useEffect(() => {
		if (status !== "finished" || (hasReel && !reelDone) || quizOn) return;
		const timer = window.setTimeout(() => socket.emit("queue:skip"), hasReel ? AFTER_REEL_MS : RESULTS_MS);
		return () => window.clearTimeout(timer);
	}, [status, socket, hasReel, reelDone, quizOn]);
	const { countdown: photoCountdown, recording: recordingClip, triggerHype } = useMomentRecorder({
		stream: camera,
		moments,
		getTimeMs,
		playing: status === "playing",
		attempt: room.playback?.attempt ?? 0,
		onClip: saveClip,
	});
	useHypeDetector({ enabled: camera !== null && status === "playing", getSingers: getLiveSingers, onHype: triggerHype });

	return (
		<>
			{song.bgmSrc && (
				<audio
					ref={bgmRef}
					src={song.bgmSrc}
					// CORS mode, so a key change (Web Audio) isn't silenced when the server is another origin.
					crossOrigin="anonymous"
					preload="auto"
					onLoadedMetadata={(event) => setSongMs(event.currentTarget.duration * 1000)}
				/>
			)}
			{song.background && (
				<SongBackground
					seed={item.id}
					coverSrc={song.coverSrc}
					songMs={songMs}
					getTimeMs={getTimeMs}
					playing={playing}
					getRate={getSpeed}
				/>
			)}
			{song.videoSrc && song.coverSrc && (
				<img
					src={song.coverSrc}
					alt=""
					className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl"
				/>
			)}
			{song.videoSrc && (
				<video
					ref={videoRef}
					src={song.videoSrc}
					muted
					playsInline
					preload="auto"
					onPlaying={() => setVideoShown(true)}
					onError={() => setVideoFailed(true)}
					className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
						videoShown ? "opacity-100" : "opacity-0"
					}`}
				/>
			)}
			<div className="absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-ink/70 to-transparent" />
			<div className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-ink/90 via-ink/40 to-transparent" />

			{started && notes.length > 0 && (
				<div className="absolute inset-x-0 top-6 h-[35%]">
					<NoteLane
							notes={notes}
							scorer={scorer}
							getTimeMs={getHeardMs}
							singers={laneSingers}
							ballHoldMs={HOST_BALL_HOLD_MS}
						/>
				</div>
			)}

			{started && (
				<div className="absolute inset-x-0 bottom-[10%] flex flex-col items-center gap-4">
					{status !== "finished" && (
						<div className="flex flex-wrap items-center justify-center gap-3">
							{/* Before a turn the banner already names who's coming in. */}
							{upNext?.part !== parts?.[currentLine] && (
								<PartSinger part={parts?.[currentLine]} room={room} size="stage" />
							)}
							{upNext && <NextTurnBanner part={upNext.part} seconds={upNext.seconds} room={room} />}
						</div>
					)}
					{countdown !== null && (
						<p
							key={countdown}
							aria-live="assertive"
							className="animate-pop-in font-display text-7xl leading-none text-brand filter-[drop-shadow(0_2px_8px_rgb(0_0_0/0.8))] md:text-9xl">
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

			{started && status !== "finished" && <LiveScores room={room} singers={liveSingers} now={scoreNow} />}

			{photoCountdown !== null && (
				<div className="absolute top-6 left-1/2 z-10 flex -translate-x-1/2 animate-pop-in items-center gap-4 rounded-3xl bg-ink/80 p-3 pr-6 backdrop-blur">
					{camera && <CameraPreview stream={camera} className="h-24 w-40 rounded-2xl" />}
					<div>
						<p className="flex items-center gap-2 font-display text-5xl text-brand">
							<Camera size={36} className="text-sunny" /> {photoCountdown}
						</p>
						<p className="text-sm text-white/80">Highlight coming up. Strike a pose!</p>
					</div>
				</div>
			)}
			{recordingClip && camera && (
				<div className="absolute bottom-[3%] left-4 z-10 flex items-center gap-2 rounded-2xl bg-ink/70 p-2 pr-3 backdrop-blur">
					<CameraPreview stream={camera} className="h-16 w-28 rounded-xl" />
					<span className="flex items-center gap-1.5 text-sm font-bold">
						<span className="size-2.5 animate-pulse rounded-full bg-flame" /> REC
					</span>
				</div>
			)}

			{buffering && (
				<div className="absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink/80 px-4 py-2 text-sm text-white/80 backdrop-blur">
					<Loader2 size={16} className="animate-spin" />
					Loading the song…
				</div>
			)}

			{videoFailed && (
				<div className="absolute top-4 left-4 flex items-center gap-2 rounded-full bg-ink/80 px-4 py-2 text-sm text-white/80 backdrop-blur">
					<VideoOff size={16} />
					Video couldn't load, playing without it
				</div>
			)}

			{status === "paused" && (
				<div className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-ink/80 px-5 py-2 font-semibold backdrop-blur">
					Paused
				</div>
			)}

			{needsClick && (
				<button
					type="button"
					onClick={() => {
						setNeedsClick(false);
						void unlockBgm();
						playMedia();
					}}
					className="absolute inset-0 z-20 flex cursor-pointer flex-col items-center justify-center gap-3 bg-ink/80 text-xl backdrop-blur-sm">
					<Volume2 size={40} className="text-orange" />
					Click anywhere to turn the sound on
				</button>
			)}

			{(status === "loading" || status === "ready") && (
				<div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-ink/85 p-6 backdrop-blur-sm">
					<div className="flex w-full max-w-5xl flex-col items-center gap-8 md:flex-row md:items-center md:gap-12">
						<div className="flex flex-1 flex-col items-center gap-6 text-center">
							{item.cover && (
								<SongCover
									songId={item.songId}
									hasCover
									className="size-40 rounded-2xl shadow-2xl shadow-black/50 md:size-48"
								/>
							)}
							<div>
								<p className="text-sm font-semibold tracking-[0.3em] text-orange uppercase">
									Up next
								</p>
								<h2 className="mt-2 text-5xl md:text-6xl">{song.title}</h2>
								<p className="mt-2 text-xl text-white/60">{song.artist}</p>
							</div>
							{loadFailed && status === "loading" ? (
								<div className="flex flex-col items-center gap-3">
									<p className="text-lg text-pink">Couldn't load "{song.title}".</p>
									<div className="flex gap-3">
										<button type="button" onClick={retryLoad} className={primaryButton}>
											<RotateCcw size={18} /> Try again
										</button>
										<button
											type="button"
											onClick={() => socket.emit("queue:skip")}
											className={secondaryButton}>
											<SkipForward size={18} fill="currentColor" /> Skip song
										</button>
									</div>
								</div>
							) : (
								<button
									type="button"
									onClick={() => {
										onStart?.();
										start();
									}}
									disabled={status !== "ready"}
									className={`${primaryButton} px-10 py-3.5 text-xl disabled:cursor-wait`}>
									{status === "ready" ? (
										<Play size={22} fill="currentColor" />
									) : (
										<Loader2 size={22} className="animate-spin" />
									)}
									{status === "ready"
										? `Start singing (${Math.max(0, autoStartIn)})`
										: "Loading the song…"}
								</button>
							)}
							<KeyStepper room={room} />
							<p className="text-white/50">Turn your Pocket Mic on to sing along.</p>
						</div>
						<div className="w-full max-w-md rounded-3xl bg-ink-900/80 p-6 ring-1 ring-white/5">
							<WhosSinging room={room} canToggle={() => true} size="large" />
						</div>
					</div>
				</div>
			)}

			{status === "finished" && (
				<SongResults
					room={room}
					item={item}
					singers={liveSingers}
					clips={songClips}
					uploading={uploading}
					onReelDone={() => setReelDone(true)}
					onNext={() => socket.emit("queue:skip")}
				/>
			)}
		</>
	);
}

function LiveScores({ room, singers, now }: { room: RoomState; singers: LiveSinger[]; now: number }) {
	if (singers.length === 0) return null;
	const player = (id: string) => room.players.find((p) => p.id === id);
	const box = "absolute top-4 right-4 w-[clamp(18rem,26vw,28rem)] rounded-2xl bg-ink/70 p-5 backdrop-blur";

	if (!room.versus) {
		return (
			<div className={box}>
				<TeamMeter score={teamScore(singers)} />
			</div>
		);
	}

	return (
		<div className={box}>
			<p className="mb-3 text-2xl font-semibold">Scoreboard</p>
			<ol className="flex flex-col gap-2 text-[clamp(1.25rem,1.8vw,1.75rem)]">
				{scoreboardRows(singers, now).map((s) => {
					const who = player(s.playerId);
					if (!who) return null;
					return (
						<li key={s.playerId} className={`flex items-center gap-3 ${s.active && s.micOn ? "" : "text-white/40"}`}>
							<PlayerIcon player={who} size={36} />
							<span className="flex-1 truncate">{who.name}</span>
							<span className="font-mono tabular-nums">{s.score}</span>
						</li>
					);
				})}
			</ol>
		</div>
	);
}

function SongResults({
	room,
	item,
	singers,
	clips,
	uploading,
	onReelDone,
	onNext,
}: {
	room: RoomState;
	item: QueueItem;
	singers: LiveSinger[];
	clips: HighlightClip[];
	/** Clips still on their way to the server. */
	uploading: number;
	onReelDone: () => void;
	/** Skips the rest of the results and brings up the next song. */
	onNext: () => void;
}) {
	// Final scores as phones submit them; live scores until they do.
	const final = room.results.find((r) => r.queueItemId === item.id)?.scores ?? [];
	const scores = new Map(
		singers.map((s) => [s.playerId, { playerId: s.playerId, score: s.score, sang: s.sang }]),
	);
	for (const s of final) scores.set(s.playerId, s);
	const all = [...scores.values()].filter((s) => s.sang);
	const player = (id: string) => room.players.find((p) => p.id === id);
	// Counted up for the reveal.
	const team = useCountUp(room.versus ? null : teamScore(all), REVEAL_MS);
	const standings = partySummary(room).standings;

	return (
		<div className="absolute inset-0 z-10 flex items-center justify-center bg-ink/85 p-6 backdrop-blur-md">
			<div
				className={`w-full animate-pop-in overflow-hidden rounded-3xl bg-ink-900/90 ring-1 ring-white/5 ${
					room.versus && standings.length > 0 ? "max-w-4xl" : "max-w-xl"
				}`}>
				<div className="bg-brand px-8 py-5">
					<p className="font-display text-3xl tracking-wide">Song finished</p>
					<p className="truncate text-lg text-white/90">{item.title}</p>
				</div>
				<div className="flex flex-col gap-4 px-8 py-8">
					{all.length === 0 ? (
						<p className="text-xl text-white/70">
							Nobody sang this one. Turn a Pocket Mic on next time!
						</p>
					) : room.versus ? (
						<div className="grid gap-8 md:grid-cols-2">
							<section className="flex flex-col gap-3">
								<h3 className="text-2xl text-white/80">This song</h3>
								<ol className="flex flex-col gap-3">
									{[...all]
										.sort((a, b) => b.score - a.score)
										.map((s, rank) => {
											const who = player(s.playerId);
											return (
												<li key={s.playerId} className="flex items-center gap-4 text-2xl">
													<span className="w-6 font-display text-white/80">{rank + 1}</span>
													{who && <PlayerIcon player={who} size={36} />}
													<span className="flex-1 truncate">{who?.name ?? "Someone"}</span>
													{rank === 0 && <Crown size={22} className="text-sunny" />}
													<span className="font-display text-3xl text-brand tabular-nums">
														{s.score}
													</span>
												</li>
											);
										})}
								</ol>
							</section>
							{standings.length > 0 && (
								<section className="flex flex-col gap-3">
									<h3 className="text-2xl text-white/80">Party leaderboard</h3>
									<Leaderboard standings={standings} size="large" />
								</section>
							)}
						</div>
					) : (
						<div className="text-center">
							<p className="text-lg text-white/70">Team score</p>
							<p className="font-display text-8xl leading-none text-brand tabular-nums">
								{Math.round(team)}
							</p>
							<div className="mx-auto mt-3 h-3 max-w-sm overflow-hidden rounded-full bg-white/15">
								<div className="h-full rounded-full bg-brand" style={{ width: `${team}%` }} />
							</div>
							<div className="mt-4 flex justify-center gap-2">
								{all.map((s) => {
									const who = player(s.playerId);
									return who && <PlayerIcon key={s.playerId} player={who} size={32} />;
								})}
							</div>
						</div>
					)}
					{clips.length > 0 && <HighlightReel clips={clips} onFinished={onReelDone} />}
					{uploading > 0 && (
						<p className="flex items-center gap-2 text-white/80">
							<Camera size={18} className="text-sunny" /> Saving {uploading} {uploading === 1 ? "highlight" : "highlights"}…
						</p>
					)}
					<div className="flex flex-wrap items-center justify-between gap-3">
						<p className="text-sm text-white/50">
							{room.queue[0]
								? `Up next: ${room.queue[0].title}`
								: "Add more songs to keep the party going."}
						</p>
						<button type="button" onClick={onNext} className={primaryButton}>
							{room.queue[0] ? "Next song" : "Done"}
							<SkipForward size={16} fill="currentColor" />
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
