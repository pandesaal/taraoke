// The Host Display during a party: header, the current page, and the player
// bar. The stage stays mounted under every page so the music keeps playing
// while someone browses songs or the queue on the big screen.
import { useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import {
	Crown,
	ListMusic,
	LogOut,
	Maximize,
	Minimize,
	Pause,
	Play,
	Search,
	Settings,
	SkipBack,
	SkipForward,
	SlidersVertical,
	SquarePlus,
	WifiOff,
} from "lucide-react";
import { MAX_GUESTS } from "../../../shared/events";
import { BrandHeader } from "../../components/BrandHeader";
import { Splash } from "../../components/Splash";
import { PlaybackProgress } from "../queue/QueueList";
import { useQueue } from "../queue/useQueue";
import { useLobby } from "../lobby/useLobby";
import { HostStage } from "./HostStage";

const BASE = "/host/party";
// How long the "couldn't join, party is full" notice stays up.
const FULL_NOTICE_MS = 8000;

const headerLink = ({ isActive }: { isActive: boolean }) =>
	`flex size-10 items-center justify-center rounded-full transition ${
		isActive ? "bg-brand text-white shadow-md shadow-pink/30" : "text-orange hover:bg-orange/10"
	}`;

export function HostParty() {
	const { status, room, me, socket, leave } = useLobby();
	const location = useLocation();
	const navigate = useNavigate();
	const stageRef = useRef<HTMLDivElement>(null);
	const [fullscreen, setFullscreen] = useState(false);
	// Name of the last person turned away because the party was full, shown for a moment.
	const [turnedAway, setTurnedAway] = useState<string | null>(null);
	const onStage = location.pathname === BASE || location.pathname === `${BASE}/`;

	// A new song on stage brings the stage back up.
	const currentId = room?.current?.id;
	useEffect(() => {
		if (currentId) navigate(BASE);
	}, [currentId, navigate]);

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
	if (!room || !me) return <Navigate to="/host" replace />;
	if (me.role !== "host") return <Navigate to="/party" replace />;

	const toggleFullscreen = () => {
		if (document.fullscreenElement) void document.exitFullscreen();
		else {
			navigate(BASE);
			void stageRef.current?.parentElement?.requestFullscreen();
		}
	};

	const endParty = () => {
		if (confirm(`End "${room.name}" for everyone?`)) {
			leave();
			navigate("/host");
		}
	};

	return (
		<div className="flex h-svh flex-col">
			<BrandHeader>
				<NavLink to={`${BASE}/discover`} className={headerLink} aria-label="Discover songs" title="Discover">
					<Search size={22} strokeWidth={2.5} />
				</NavLink>
				<NavLink to={`${BASE}/queue`} className={headerLink} aria-label="Queue" title="Queue">
					<ListMusic size={22} strokeWidth={2.5} />
				</NavLink>
				<NavLink to={`${BASE}/settings`} className={headerLink} aria-label="Party settings and QR code" title="Party">
					<SquarePlus size={22} strokeWidth={2.5} />
				</NavLink>
				<button
					type="button"
					onClick={endParty}
					aria-label="End party"
					title="End party"
					className="flex size-10 cursor-pointer items-center justify-center rounded-full text-orange transition hover:bg-orange/10">
					<LogOut size={22} strokeWidth={2.5} />
				</button>
			</BrandHeader>

			{turnedAway && (
				<p className="flex items-center justify-center gap-2 bg-ink-700 px-4 py-1.5 text-sm">
					<Crown size={14} className="text-orange" />
					{turnedAway} couldn't join: the party is full ({MAX_GUESTS}/{MAX_GUESTS}). Premium raises the limit.
				</p>
			)}
			{status === "reconnecting" && (
				<p className="flex items-center justify-center gap-2 bg-flame px-4 py-1 text-sm">
					<WifiOff size={14} /> Reconnecting to the party server…
				</p>
			)}

			<div className="relative min-h-0 flex-1 bg-ink-900">
				{/* Hidden rather than unmounted while another page is open, so the song plays on. */}
				<div className={`absolute inset-0 ${onStage || fullscreen ? "" : "invisible"}`}>
					<HostStage containerRef={stageRef} />
				</div>
				{!onStage && !fullscreen && (
					<div className="absolute inset-0 overflow-y-auto bg-ink">
						<Outlet />
					</div>
				)}
			</div>

			<PlayerBar fullscreen={fullscreen} onFullscreen={toggleFullscreen} onCommand={(c) => socket.emit("playback:command", c)} />
		</div>
	);
}

function PlayerBar({
	fullscreen,
	onFullscreen,
	onCommand,
}: {
	fullscreen: boolean;
	onFullscreen: () => void;
	onCommand: (command: "play" | "pause" | "restart") => void;
}) {
	const { room } = useLobby();
	const { current, skip } = useQueue();
	const playing = room?.playback?.status === "playing";
	const icon = "flex size-10 cursor-pointer items-center justify-center rounded-full transition hover:bg-white/15 disabled:cursor-default disabled:opacity-40";

	return (
		<footer className="bg-linear-to-b from-orange to-pink text-white">
			<div className="mx-auto flex h-20 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
				<button type="button" onClick={onFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} className={icon}>
					{fullscreen ? <Minimize size={26} /> : <Maximize size={26} />}
				</button>
				<div className="w-28 min-w-0 sm:w-44">
					<p className="truncate font-display text-xl tracking-wide">{current?.title ?? "Nothing on"}</p>
					<p className="truncate text-xs text-white/90">{current?.artist ?? "Add a song to start"}</p>
				</div>
				<div className="flex min-w-0 flex-1 flex-col items-center gap-1">
					<div className="flex items-center gap-2">
						<button type="button" onClick={() => onCommand("restart")} disabled={!current} aria-label="Restart song" className={icon}>
							<SkipBack size={22} fill="currentColor" />
						</button>
						<button
							type="button"
							onClick={() => onCommand(playing ? "pause" : "play")}
							disabled={!current}
							aria-label={playing ? "Pause" : "Play"}
							className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-white text-pink transition hover:scale-105 disabled:cursor-default disabled:opacity-40">
							{playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" className="translate-x-px" />}
						</button>
						<button type="button" onClick={skip} disabled={!current} aria-label="Skip to the next song" className={icon}>
							<SkipForward size={22} fill="currentColor" />
						</button>
					</div>
					<PlaybackProgress playback={room?.playback ?? null} className="w-full max-w-md" />
				</div>
				<div className="flex items-center gap-1">
					<NavLink to={`${BASE}/queue`} aria-label="Queue" title="Queue" className={icon}>
						<ListMusic size={24} />
					</NavLink>
					<button type="button" disabled aria-label="Audio settings (coming soon)" title="Audio settings: coming soon" className={icon}>
						<SlidersVertical size={24} />
					</button>
					<NavLink to={`${BASE}/settings`} aria-label="Party settings" title="Party settings" className={icon}>
						<Settings size={24} />
					</NavLink>
				</div>
			</div>
		</footer>
	);
}
