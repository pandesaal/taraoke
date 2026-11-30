// A Pocket Mic's singing: follows playback, scores the singer's pitch and sends updates.
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { DEFAULT_HOST_OUTPUT_MS, keyShift, type SingerUpdate } from "../../../shared/events";
import { playbackTimeMs } from "../../lib/serverClock";
import { getSong, toPlayableSong } from "../../songs/library";
import type { Song } from "../../songs/song";
import { findCurrentLine, useLyrics } from "../lyrics/useLyrics";
import { ALL } from "../parts/parts";
import { useParts } from "../parts/useParts";
import { SILENCE_THRESHOLD, type PitchListener } from "../pitch/pitchDetector";
import { frequencyToMidi, midiToFrequency } from "../pitch/notes";
import { usePitch } from "../pitch/usePitch";
import { createLatencyEstimator } from "../scoring/latency";
import { notesForLyrics, shiftNotes } from "../scoring/lyricNotes";
import { createOctaveFollower, nearestNoteMidi, octaveShiftFor } from "../scoring/octave";
import { useVoiceRange } from "./useVoiceRange";
import { createPitchTrail } from "../scoring/pitchTrail";
import { createScorer } from "../scoring/score";
import { useLobby, useSingerUpdates } from "../lobby/useLobby";
import { PhoneSingerContext, type OtherSinger, type PhoneSinger } from "./usePhoneSinger";
import { usePhoneAudio } from "./usePhoneAudio";

// Live updates go out this often.
const UPDATE_MS = 100;
// Assumed until the mic reports its own: the host's speakers plus this phone's mic.
const DEFAULT_TOTAL_LATENCY_MS = 150;
const DEFAULT_INPUT_LATENCY_MS = 40;
// Singing for at least this long counts as having sung the song.
const SANG_MS = 1500;
const STALE_SINGER_MS = 5000;
// Singing this early for your part already counts (people come in a little early).
const EARLY_PART_MS = 300;
// Points kept for the next update at most (a few seconds' worth), in case updates stall.
const MAX_PENDING_POINTS = 300;

export function PhoneSingerProvider({ children }: { children: ReactNode }) {
	const { room, me, socket } = useLobby();
	const item = room?.current ?? null;
	const playback = room?.playback ?? null;
	const [loaded, setLoaded] = useState<{ itemId: string; song: Song } | null>(null);
	const [micWanted, setMicWanted] = useState(false);
	// Tagged with the song and attempt it's for, so a new song or a restart shows 0.
	const [liveScore, setLiveScore] = useState({ key: "", score: 0 });
	const [singers, setSingers] = useState<OtherSinger[]>([]);
	const [showScreen, setShowScreen] = useState(true);
	const [showVideo, setShowVideo] = useState(true);

	// The song loads once the host has it ready (with up-to-date notes).
	const itemId = item?.id;
	const songId = item?.songId;
	const songReady = Boolean(playback && playback.status !== "loading");
	useEffect(() => {
		if (!itemId || !songId || !songReady || loaded?.itemId === itemId) return;
		let cancelled = false;
		getSong(songId).then(
			(stored) => !cancelled && setLoaded({ itemId, song: toPlayableSong(stored) }),
			(err) => console.error("Couldn't load the song:", err),
		);
		return () => {
			cancelled = true;
		};
	}, [itemId, songId, songReady, loaded?.itemId]);

	const song = item && loaded?.itemId === item.id ? loaded.song : null;
	const lines = useLyrics(song?.lrc ?? "", song?.notes);
	const shift = room ? keyShift(room.audio) : 0;
	const notes = useMemo(() => shiftNotes(notesForLyrics(song?.notes ?? [], lines), shift), [song?.notes, lines, shift]);
	const parts = useParts(lines, room, item?.id);
	const inLineup = Boolean(me && room?.lineup?.queueItemId === item?.id && room?.lineup?.singers.includes(me.id));
	// This phone's lines: its verses and the chorus.
	const myLines = useMemo(
		() => (parts ? parts.map((part) => inLineup && (part === ALL || part === me?.id)) : null),
		[parts, inLineup, me?.id],
	);
	// Only your own lines are scored.
	const scorer = useMemo(() => {
		const scored = myLines && notes.map((note) => myLines[Math.max(0, findCurrentLine(lines, note.startMs))] === true);
		return createScorer(notes, scored ?? undefined);
	}, [notes, lines, myLines]);
	const latency = useMemo(() => createLatencyEstimator(notes, DEFAULT_TOTAL_LATENCY_MS), [notes]);
	const trail = useMemo(() => createPitchTrail(), []);
	const follower = useMemo(() => createOctaveFollower(), []);
	// With a known range, the song is drawn in one octave throughout; otherwise it follows the singer.
	const [range] = useVoiceRange();
	const fixedShift = useMemo(() => (range ? octaveShiftFor(range, notes) : null), [range, notes]);
	// The octave the line is drawn in, and the points not yet sent to the host.
	const shiftRef = useRef(0);
	const pendingPoints = useRef<[number, number | null][]>([]);
	// A ref, so the range loading or changing mid-song doesn't reset the score. Before the reset below, which reads it.
	const fixedShiftRef = useRef(fixedShift);
	useEffect(() => {
		fixedShiftRef.current = fixedShift;
		if (fixedShift !== null) shiftRef.current = fixedShift;
	}, [fixedShift]);

	const playbackRef = useRef(playback);
	const micOnRef = useRef(false);
	// Whether song time `timeMs` is in one of this phone's lines.
	const isMyLineRef = useRef<(timeMs: number) => boolean>(() => true);
	useEffect(() => {
		playbackRef.current = playback;
	}, [playback]);
	useEffect(() => {
		isMyLineRef.current = (timeMs) =>
			!myLines || myLines[findCurrentLine(lines, timeMs + EARLY_PART_MS)] === true;
	}, [lines, myLines]);

	// What this phone did for the song on stage.
	const sung = useRef({
		itemId: "",
		scorer,
		sangMs: 0,
		lastTimeMs: 0,
		midi: null as number | null,
		joined: false,
		finalSent: false,
	});

	// A new song (or none), or the same song restarted: start fresh.
	const songItemId = song ? item?.id ?? "" : "";
	const attempt = playback?.attempt ?? 0;
	// Changes whenever this phone's score should start over.
	const scoreKey = `${songItemId}#${attempt}`;
	useEffect(() => {
		const previous = sung.current;
		if (previous.itemId && previous.itemId !== songItemId && previous.joined && !previous.finalSent) {
			socket.emit("singer:final", {
				queueItemId: previous.itemId,
				score: previous.scorer.resultUntil(previous.lastTimeMs).score,
				sang: previous.sangMs >= SANG_MS,
			});
		}
		scorer.reset();
		trail.clear();
		follower.reset();
		shiftRef.current = fixedShiftRef.current ?? 0;
		pendingPoints.current = [];
		sung.current = { itemId: songItemId, scorer, sangMs: 0, lastTimeMs: 0, midi: null, joined: false, finalSent: false };
		// attempt is part of the key: a restart resets everything here too.
	}, [songItemId, attempt, scorer, trail, follower, socket]);

	const getTimeMs = useCallback(() => (playbackRef.current ? playbackTimeMs(playbackRef.current) : 0), []);
	// Loudest level since the last update; singing along counts too (it's hype).
	const level = useRef(0);

	const handlePitch = useCallback<PitchListener>(
		(reading, volume) => {
			const pb = playbackRef.current;
			if (!micOnRef.current || !pb || pb.status !== "playing" || !sung.current.itemId) return;
			level.current = Math.max(level.current, volume);
			const clockMs = getTimeMs();
			const midi = reading && frequencyToMidi(reading.frequency);
			latency.add(clockMs, midi);
			const timeMs = clockMs - latency.totalMs();
			trail.add(timeMs, midi, volume > SILENCE_THRESHOLD);
			const point = trail.latestSung();
			const current = point?.timeMs === timeMs ? point.midi : null;
			scorer.addFrame({ timeMs, frequency: current === null ? null : midiToFrequency(current) });
			const s = sung.current;
			// Outside your own lines, your singing isn't counted or shown to the party.
			const mine = isMyLineRef.current(timeMs);
			if (current !== null && mine && s.lastTimeMs) s.sangMs += Math.min(100, Math.max(0, timeMs - s.lastTimeMs));
			s.lastTimeMs = timeMs;
			s.midi = mine ? current : null;
			s.joined = true;
			shiftRef.current = fixedShiftRef.current ?? follower.update(current, nearestNoteMidi(notes, timeMs));
			const pending = pendingPoints.current;
			pending.push([timeMs, s.midi]);
			if (pending.length > MAX_PENDING_POINTS) pending.splice(0, pending.length - MAX_PENDING_POINTS);
		},
		[getTimeMs, latency, trail, scorer, follower, notes],
	);
	const mic = usePitch(handlePitch);
	// Stable functions, unlike the object around them.
	const { latency: micLatency, start: startMic, stop: stopMic } = mic;
	// On while wanted, unless the mic failed (then the next tap tries again).
	const micOn = micWanted && mic.status !== "denied" && mic.status !== "error";
	useEffect(() => {
		micOnRef.current = micOn;
	}, [micOn]);

	// Guess the Song listens with speech recognition, which needs the mic to itself.
	const quizOn = Boolean(room?.quiz);
	const pausedForQuiz = useRef(false);
	useEffect(() => {
		if (quizOn) {
			stopMic();
			pausedForQuiz.current = true;
		} else if (pausedForQuiz.current) {
			pausedForQuiz.current = false;
			if (micWanted) void startMic();
		}
	}, [quizOn, micWanted, startMic, stopMic]);

	// Online, the song comes out of this phone; otherwise out of the host's speakers.
	const online = room?.online === true;
	// The host's calibrated speaker delay.
	const hostOutputMs = room?.hostOutputMs ?? DEFAULT_HOST_OUTPUT_MS;
	const { audioRef, deviceVolume, setDeviceVolume, blocked: audioBlocked, unlock: unlockAudio } = usePhoneAudio({
		enabled: online && Boolean(song?.bgmSrc),
		playback,
		getTimeMs,
		shift,
		partyVolume: room?.audio.volume ?? 1,
	});

	useEffect(() => {
		const reported = mic.status === "listening" ? micLatency() : null;
		if (reported) latency.setReported(reported.inputMs + (online ? reported.outputMs : hostOutputMs));
	}, [mic.status, micLatency, latency, online, hostOutputMs]);

	const getHeardMs = useCallback(() => {
		const inputMs = micLatency()?.inputMs ?? DEFAULT_INPUT_LATENCY_MS;
		return getTimeMs() - Math.max(0, latency.totalMs() - inputMs);
	}, [getTimeMs, micLatency, latency]);

	const getOctaveShift = useCallback(() => shiftRef.current, []);

	const toggleMic = useCallback(() => {
		if (micOn) {
			stopMic();
			setMicWanted(false);
		} else {
			// From the tap, which browsers require for mic access (and, online, for sound).
			stopMic();
			void startMic();
			setMicWanted(true);
			if (online) unlockAudio();
		}
	}, [micOn, startMic, stopMic, online, unlockAudio]);

	const sendFinal = useCallback(
		(itemId: string, finalScore: number) => {
			const s = sung.current;
			if (s.itemId !== itemId || !s.joined || s.finalSent) return;
			s.finalSent = true;
			socket.emit("singer:final", { queueItemId: itemId, score: finalScore, sang: s.sangMs >= SANG_MS });
		},
		[socket],
	);

	// Before the final score below, so it skips scrubbed stretches.
	const skipped = JSON.stringify(playback?.skipped ?? []);
	useEffect(() => {
		scorer.setSkipped(JSON.parse(skipped));
	}, [scorer, skipped, scoreKey]);

	// Live updates while the song plays.
	useEffect(() => {
		if (!itemId || !song || playback?.status !== "playing") return;
		const timer = window.setInterval(() => {
			const s = sung.current;
			if (!micOnRef.current && !s.joined) return;
			const live = scorer.resultUntil(getTimeMs() - latency.totalMs()).score;
			setLiveScore({ key: scoreKey, score: live });
			socket.emit("singer:update", {
				queueItemId: itemId,
				timeMs: s.lastTimeMs,
				midi: micOnRef.current ? s.midi : null,
				score: live,
				sang: s.sangMs >= SANG_MS,
				micOn: micOnRef.current,
				level: level.current,
				points: pendingPoints.current.splice(0),
				octaveShift: shiftRef.current,
			});
			level.current = 0;
		}, UPDATE_MS);
		return () => window.clearInterval(timer);
	}, [itemId, scoreKey, song, playback?.status, scorer, latency, getTimeMs, socket]);

	// The final score, when the song ends.
	useEffect(() => {
		if (itemId && playback?.status === "finished") sendFinal(itemId, scorer.result().score);
	}, [itemId, playback?.status, scorer, sendFinal]);

	// Everyone else's live scores.
	const others = useRef(new Map<string, OtherSinger>());
	const onSinger = useCallback((update: SingerUpdate) => {
		others.current.set(update.playerId, { ...update, receivedAt: performance.now() });
	}, []);
	useSingerUpdates(onSinger);
	useEffect(() => {
		const timer = window.setInterval(() => {
			const now = performance.now();
			const mine: OtherSinger | null =
				me && itemId && (micOnRef.current || sung.current.joined)
					? {
							playerId: me.id,
							queueItemId: itemId,
							timeMs: 0,
							midi: null,
							score: scorer.resultUntil(getTimeMs() - latency.totalMs()).score,
							sang: sung.current.sangMs >= SANG_MS,
							micOn: micOnRef.current,
							receivedAt: now,
						}
					: null;
			const list = [...others.current.values()].filter(
				(s) => s.queueItemId === itemId && s.playerId !== me?.id && (s.micOn || s.sang) && now - s.receivedAt < STALE_SINGER_MS,
			);
			setSingers(mine ? [mine, ...list] : list);
		}, 250);
		return () => window.clearInterval(timer);
	}, [me, itemId, scorer, getTimeMs, latency]);

	const value: PhoneSinger = {
		item,
		playback,
		song,
		lines,
		notes,
		scorer,
		trail,
		latency,
		parts,
		inLineup,
		getTimeMs,
		getHeardMs,
		getOctaveShift,
		micOn,
		micStatus: mic.status,
		toggleMic,
		score: liveScore.key === scoreKey ? liveScore.score : 0,
		singers,
		showScreen,
		setShowScreen,
		showVideo,
		setShowVideo,
		online,
		deviceVolume,
		setDeviceVolume,
		audioBlocked,
		unlockAudio,
	};

	return (
		<PhoneSingerContext.Provider value={value}>
			{/* CORS mode, so a key change (Web Audio) isn't silenced when the server is another origin. */}
			{online && song?.bgmSrc && <audio ref={audioRef} src={song.bgmSrc} crossOrigin="anonymous" preload="auto" />}
			{children}
		</PhoneSingerContext.Provider>
	);
}
