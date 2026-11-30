// The Host Display during a party: header, the current page, and the player bar.
import { useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate, Link } from "react-router";
import {
	Crown,
	CircleHelp,
	Disc3,
	List,
	ListMusic,
	LogOut,
	Maximize,
	Minimize,
	Pause,
	Play,
	Settings,
	SkipBack,
	SkipForward,
	SlidersVertical,
	Square,
	SquarePlus,
	WifiOff,
} from "lucide-react";
import { PREMIUM_GUESTS, type RoomState } from "../../../shared/events";
import { BrandHeader } from "../../components/BrandHeader";
import { SongCover } from "../../components/SongCover";
import { Splash } from "../../components/Splash";
import { PlaybackProgress, StopSongModal } from "../queue/QueueList";
import { useQueue } from "../queue/useQueue";
import { ConfirmModal, Modal } from "../lobby/ui";
import { HowToPlay } from "./HowToPlay";
import { newSingers } from "./joinNotices";
import { CalibrationModal } from "./CalibrationModal";
import { calibrationDue, savedHostOutputMs } from "./calibration";
import { useLobby } from "../lobby/useLobby";
import { sendHostCommand, sendHostSeek } from "./hostCommands";
import { ProfileButton } from "../account/ProfileButton";
import { useSendPendingInvites } from "../social/pendingInvites";
import { HostStage } from "./HostStage";
import { QuizStartModal } from "../quiz/QuizStage";
import { useIdle } from "../../lib/useIdle";
import { Tooltip } from "../../components/Tooltip";

const BASE = "/host/party";
// How long the "couldn't join, party is full" notice stays up.
const FULL_NOTICE_MS = 8000;
// Each "{name} joined!" notice stays up this long.
const JOIN_NOTICE_MS = 5000;
// With no mouse or key activity for this long during a song, the header and player bar hide.
const THEATER_IDLE_MS = 3000;

const headerLink = ({ isActive }: { isActive: boolean }) =>
	`flex size-10 cursor-pointer items-center justify-center rounded-full transition ${
		isActive ? "bg-brand text-white shadow-md shadow-pink/30" : "text-orange hover:bg-orange/10"
	}`;

export function HostParty() {
	useSendPendingInvites();
	const { status, room, me, socket, leave } = useLobby();
	const location = useLocation();
	const navigate = useNavigate();
	const stageRef = useRef<HTMLDivElement>(null);
	const [fullscreen, setFullscreen] = useState(false);
	// Name of the last person turned away because the party was full, shown for a moment.
	const [turnedAway, setTurnedAway] = useState<string | null>(null);
	// "exit": leave the party for the mode picker. "new": end it to make another.
	const [confirming, setConfirming] = useState<"exit" | "new" | "restart" | "quiz" | "stop" | "help" | null>(null);
	// Offered once per device, the first time it hosts.
	const [calibrating, setCalibrating] = useState(calibrationDue);
	// Names of singers who joined, shown one at a time while no song plays.
	const [joined, setJoined] = useState<string[]>([]);
	// Players already here when this screen opened don't get a notice. Null until the room arrives.
	const [startIds] = useState(() => (room ? new Set(room.players.map((p) => p.id)) : null));
	const known = useRef<Set<string> | null>(startIds);
	// Where to go once this device has ended its party.
	const [exitTo, setExitTo] = useState("/");
	const onStage = location.pathname === BASE || location.pathname === `${BASE}/`;
	const idle = useIdle(THEATER_IDLE_MS);

	// A new song brings the stage back up.
	const hasRoom = room !== null;
	const currentId = room?.current?.id ?? "";
	// Undefined until the party has (re)connected.
	const shownId = useRef<string>(undefined);
	useEffect(() => {
		if (!hasRoom || currentId === shownId.current) return;
		const first = shownId.current === undefined;
		shownId.current = currentId;
		if (currentId && !first) navigate(BASE);
	}, [hasRoom, currentId, navigate]);

	// Guess the Song plays on the stage.
	const quizOn = Boolean(room?.quiz);
	useEffect(() => {
		if (quizOn) navigate(BASE);
	}, [quizOn, navigate]);

	useEffect(() => {
		const onState = (state: RoomState) => {
			const ids = state.players.map((p) => p.id);
			if (!known.current) {
				known.current = new Set(ids);
				return;
			}
			const fresh = newSingers(known.current, state.players);
			ids.forEach((id) => known.current!.add(id));
			if (fresh.length) setJoined((names) => [...names, ...fresh.map((p) => p.name)]);
		};
		socket.on("room:state", onState);
		return () => {
			socket.off("room:state", onState);
		};
	}, [socket]);
	// The party starts at the default delay; this device's calibration replaces it.
	const isHost = me?.role === "host";
	useEffect(() => {
		const saved = savedHostOutputMs();
		if (hasRoom && isHost && saved !== null) socket.emit("room:settings", { hostOutputMs: saved });
	}, [hasRoom, isHost, socket]);

	// Never over a playing song: they wait for it to end.
	const songPlaying = room?.playback?.status === "playing";
	useEffect(() => {
		if (!joined.length || songPlaying) return;
		const timer = window.setTimeout(() => setJoined((names) => names.slice(1)), JOIN_NOTICE_MS);
		return () => window.clearTimeout(timer);
	}, [joined, songPlaying]);

	useEffect(() => {
		const onFull = (name: string) => setTurnedAway(name);
		socket.on("room:full", onFull);
		return () => {
			socket.off("room:full", onFull);
		};
	}, [socket]);
	useEffect(() => {
		if (!turnedAway) return;
		const timer = window.setTimeout(() => setTurnedAway(null), FULL_NOTICE_MS);
		return () => window.clearTimeout(timer);
	}, [turnedAway]);

	useEffect(() => {
		const onChange = () => setFullscreen(document.fullscreenElement !== null);
		document.addEventListener("fullscreenchange", onChange);
		return () => document.removeEventListener("fullscreenchange", onChange);
	}, []);

	if (status === "resuming") return <Splash />;
	// Not in a party: back to the start.
	if (!room || !me) return <Navigate to={exitTo} replace />;
	if (me.role !== "host") return <Navigate to="/party" replace />;

	const toggleFullscreen = () => {
		if (document.fullscreenElement) void document.exitFullscreen();
		else {
			navigate(BASE);
			void stageRef.current?.parentElement?.requestFullscreen();
		}
	};

	// Theater mode: just the stage while a song plays and nobody's touching anything.
	const theater = onStage && room.playback?.status === "playing" && !fullscreen && idle;

	// Ending the party clears the room, and the redirect above then goes to `then`.
	const endParty = (then: string) => {
		setConfirming(null);
		setExitTo(then);
		leave();
	};

	return (
		<div className={`flex h-svh flex-col ${theater ? "cursor-none" : ""}`}>
			{!theater && (
				<BrandHeader homeTo={`${BASE}/discover`}>
					<Tooltip label="How to play">
						<button
							type="button"
							onClick={() => setConfirming("help")}
							aria-label="How to play"
							className={headerLink({ isActive: false })}>
							<CircleHelp size={22} strokeWidth={2.5} />
						</button>
					</Tooltip>
					<Tooltip label="Songbook">
						<NavLink to={`${BASE}/discover`} className={headerLink} aria-label="Songbook">
							<ListMusic size={22} strokeWidth={2.5} />
						</NavLink>
					</Tooltip>
					<Tooltip label="Guess the Song">
						<button
							type="button"
							onClick={() => setConfirming("quiz")}
							disabled={quizOn}
							aria-label="Guess the Song"
							className={`${headerLink({ isActive: quizOn })} disabled:cursor-default`}>
							<Disc3 size={22} strokeWidth={2.5} />
						</button>
					</Tooltip>
					<Tooltip label="Make a new party">
						<button
							type="button"
							onClick={() => setConfirming("new")}
							aria-label="Make a new party"
							className={headerLink({ isActive: false })}>
							<SquarePlus size={22} strokeWidth={2.5} />
						</button>
					</Tooltip>
					<ProfileButton to={`${BASE}/profile`} size={26} className={headerLink} tooltip />
					<Tooltip label="Exit the party" align="end">
						<button
							type="button"
							onClick={() => setConfirming("exit")}
							aria-label="Exit the party"
							className={headerLink({ isActive: false })}>
							<LogOut size={22} strokeWidth={2.5} />
						</button>
					</Tooltip>
				</BrandHeader>
			)}

			{turnedAway && (
				<p className="flex items-center justify-center gap-2 bg-ink-700 px-4 py-1.5 text-sm">
					<Crown size={14} className="text-orange" />
					{turnedAway} couldn't join: the party is full ({room?.guestLimit}/{room?.guestLimit}).
					{room && room.guestLimit < PREMIUM_GUESTS && (
						<Link to={`${BASE}/premium`} className="ml-2 rounded-full bg-brand px-3 py-0.5 font-semibold">
							Go Premium for up to {PREMIUM_GUESTS}
						</Link>
					)}
				</p>
			)}
			{status === "reconnecting" && (
				<p className="flex items-center justify-center gap-2 bg-flame px-4 py-1 text-sm">
					<WifiOff size={14} /> Reconnecting to the party server…
				</p>
			)}

			<div className="relative min-h-0 flex-1 bg-ink-900">
				{joined.length > 0 && !songPlaying && (
					<p
						key={joined[0]}
						role="status"
						className="absolute bottom-4 left-4 z-20 animate-pop-in rounded-2xl bg-ink/90 px-5 py-3 text-lg shadow-lg backdrop-blur">
						<span className="font-semibold text-sunny">{joined[0]}</span> joined! Check your phone to finish setup.
					</p>
				)}
				{/* Hidden rather than unmounted while another page is open, so the song plays on. */}
				<div className={`absolute inset-0 ${onStage || fullscreen ? "" : "invisible"}`}>
					<HostStage
						containerRef={stageRef}
						onStart={() => {
							if (!document.fullscreenElement) toggleFullscreen();
						}}
					/>
				</div>
				{!onStage && !fullscreen && (
					<div className="absolute inset-0 overflow-y-auto bg-ink">
						<Outlet />
					</div>
				)}
			</div>

			{!theater && (
				<PlayerBar
					fullscreen={fullscreen}
					onFullscreen={toggleFullscreen}
					onCommand={(c) => (c === "restart" ? setConfirming("restart") : sendHostCommand(c))}
					onStop={() => setConfirming("stop")}
				/>
			)}

			{confirming === "quiz" && (
				<QuizStartModal onStarted={() => setConfirming(null)} onClose={() => setConfirming(null)} />
			)}
			{confirming === "exit" && (
				<ConfirmModal
					title="End the party?"
					message={
						<>
							This ends "{room.name}" for everyone and takes this screen back to choosing how to
							play.
						</>
					}
					confirmLabel="End party"
					onConfirm={() => endParty("/")}
					onClose={() => setConfirming(null)}
				/>
			)}
			{confirming === "restart" && room.current && (
				<ConfirmModal
					title="Restart the song?"
					message={<>"{room.current.title}" starts over, and everyone's score for it resets.</>}
					confirmLabel="Restart"
					onConfirm={() => {
						setConfirming(null);
						sendHostCommand("restart");
					}}
					onClose={() => setConfirming(null)}
				/>
			)}
			{calibrating && <CalibrationModal onClose={() => setCalibrating(false)} />}
			{confirming === "help" && (
				<Modal title="How to play" onClose={() => setConfirming(null)}>
					<HowToPlay size="modal" />
				</Modal>
			)}
			{confirming === "stop" && room.current && (
				<StopSongModal title={room.current.title} onClose={() => setConfirming(null)} />
			)}
			{confirming === "new" && (
				<ConfirmModal
					title="Make a new party?"
					message={<>Making a new party will end "{room.name}" for everyone.</>}
					confirmLabel="End it and make a new one"
					onConfirm={() => endParty("/host")}
					onClose={() => setConfirming(null)}
				/>
			)}
		</div>
	);
}

function PlayerBar({
	fullscreen,
	onFullscreen,
	onCommand,
	onStop,
}: {
	fullscreen: boolean;
	onFullscreen: () => void;
	onCommand: (command: "play" | "pause" | "restart") => void;
	/** Asks before stopping the song (the queue stays). */
	onStop: () => void;
}) {
	const { room } = useLobby();
	const { current: onStage, items, skip } = useQueue();
	const queued = items.length > 0;
	// The song on stage waits during Guess the Song.
	const current = room?.quiz ? null : onStage;
	const playing = room?.playback?.status === "playing";
	const icon =
		"flex size-10 cursor-pointer items-center justify-center rounded-full transition hover:bg-white/15 disabled:cursor-default disabled:opacity-40";
	// Restart, stop and skip, around the play button.
	const control =
		"flex size-8 cursor-pointer items-center justify-center rounded-full transition hover:bg-white/15 disabled:cursor-default disabled:opacity-40";

	return (
		<footer className="bg-linear-to-b from-orange to-pink text-white">
			<div className="mx-auto flex h-20 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
				<div className="flex w-28 min-w-0 items-center gap-3 sm:w-60">
					{current && (
						<SongCover
							songId={current.songId}
							hasCover={current.cover === true}
							iconSize={20}
							className="hidden size-12 rounded-md shadow-md shadow-black/20 sm:flex"
						/>
					)}
					<div className="min-w-0">
						<p className="truncate font-display text-xl leading-none tracking-wide">
							{current?.title ?? "-"}
						</p>
						<p className="truncate text-xs text-white/90">{current?.artist ?? "-"}</p>
					</div>
				</div>
				<div className="flex min-w-0 flex-1 flex-col items-center gap-1">
					<div className="flex items-center gap-3">
						<Tooltip label="Restart song" side="top">
							<button
								type="button"
								onClick={() => onCommand("restart")}
								disabled={!current}
								aria-label="Restart song"
								className={control}>
								<SkipBack size={18} fill="currentColor" />
							</button>
						</Tooltip>
						<Tooltip label={playing ? "Pause" : "Play"} side="top">
							<button
								type="button"
								onClick={() => onCommand(playing ? "pause" : "play")}
								disabled={!current}
								aria-label={playing ? "Pause" : "Play"}
								className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-white text-pink transition hover:scale-105 disabled:cursor-default disabled:opacity-40">
								{playing ? (
									<Pause size={15} fill="currentColor" />
								) : (
									<Play size={15} fill="currentColor" className="translate-x-px" />
								)}
							</button>
						</Tooltip>
						<Tooltip label="Stop song" side="top">
							<button type="button" onClick={onStop} disabled={!current} aria-label="Stop song" className={control}>
								<Square size={15} fill="currentColor" />
							</button>
						</Tooltip>
						{queued && (
							<Tooltip label="Skip to the next song" side="top">
								<button
									type="button"
									onClick={skip}
									disabled={Boolean(room?.quiz)}
									aria-label="Skip to the next song"
									className={control}>
									<SkipForward size={18} fill="currentColor" />
								</button>
							</Tooltip>
						)}
					</div>
					<PlaybackProgress playback={room?.playback ?? null} onSeek={sendHostSeek} className="w-full max-w-md" />
				</div>
				<div className="flex items-center gap-1">
					<Tooltip label="Queue" side="top">
						<NavLink to={`${BASE}/queue`} aria-label="Queue" className={icon}>
							<List size={24} />
						</NavLink>
					</Tooltip>
					<Tooltip label="Audio settings" side="top">
						<NavLink to={`${BASE}/audio`} aria-label="Audio settings" className={icon}>
							<SlidersVertical size={24} />
						</NavLink>
					</Tooltip>
					<Tooltip label="Party settings" side="top">
						<NavLink to={`${BASE}/settings`} aria-label="Party settings" className={icon}>
							<Settings size={24} />
						</NavLink>
					</Tooltip>
					<Tooltip label={fullscreen ? "Exit full screen" : "Full screen"} side="top" align="end">
						<button
							type="button"
							onClick={onFullscreen}
							aria-label={fullscreen ? "Exit full screen" : "Full screen"}
							className={icon}>
							{fullscreen ? <Minimize size={26} /> : <Maximize size={26} />}
						</button>
					</Tooltip>
				</div>
			</div>
		</footer>
	);
}
