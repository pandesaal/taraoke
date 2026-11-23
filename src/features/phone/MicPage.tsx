// The Pocket Mic's main tab: mic switch, score, and the optional second screen.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
	Eye,
	EyeOff,
	Film,
	Headphones,
	Loader2,
	Pause,
	Play,
	Save,
	SkipForward,
	TriangleAlert,
	Volume2,
} from "lucide-react";
import { primaryButton, secondaryButton } from "../../components/styles";
import { useAccount } from "../account/useAccount";
import { LyricsDisplay } from "../lyrics/LyricsDisplay";
import { setLyricProgress } from "../lyrics/lyricWipe";
import { findCurrentLine, LYRIC_LEAD_MS } from "../lyrics/useLyrics";
import { isSung, lineProgress } from "../scoring/lyricNotes";
import { NoteLane } from "../scoring/NoteLane";
import { PlayerIcon, Toggle } from "../lobby/ui";
import { useLobby } from "../lobby/useLobby";
import { WhosSinging } from "../parts/WhosSinging";
import { MicButton, MyVolume } from "./PhoneParty";
import { TurnCue } from "./TurnCue";
import { PhotoCountdown } from "./PhotoCountdown";
import { ReactionBar } from "../reactions/ReactionBar";
import { ReactionLayer } from "../reactions/ReactionLayer";
import { teamScore } from "../../../shared/standings";
import { TeamMeter } from "../scores/Standings";

const ordinal = (n: number) =>
	`${n}${["th", "st", "nd", "rd"][n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10] ?? "th"}`;
import { useFollowVideo } from "./useFollowVideo";
import { usePhoneSinger, type OtherSinger } from "./usePhoneSinger";

export function MicPage() {
	const { room, me, socket } = useLobby();
	const singer = usePhoneSinger();
	const {
		item,
		playback,
		song,
		micOn,
		toggleMic,
		micStatus,
		score,
		showScreen,
		setShowScreen,
		showVideo,
		setShowVideo,
	} = singer;
	const { online, audioBlocked, unlockAudio, deviceVolume, setDeviceVolume } = singer;
	if (!room) return null;

	const command = (c: "play" | "pause") => socket.emit("playback:command", c);
	const micProblem = micStatus === "denied" || micStatus === "error";
	const playing = playback?.status === "playing";
	const onStage = song && playback && ["playing", "paused", "finished"].includes(playback.status);

	return (
		<div className="flex min-h-full flex-col">
			{!item ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
					<p className="text-2xl">No song on yet</p>
					<p className="text-white/60">Pick one from Discover and it'll start on the big screen.</p>
					<Link to="/party/discover" className={primaryButton}>
						Discover songs
					</Link>
				</div>
			) : !onStage ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
					<p className="text-sm font-semibold tracking-[0.3em] text-orange uppercase">Up next</p>
					<p className="text-4xl">{item.title}</p>
					<p className="text-white/60">{item.artist}</p>
					{playback?.status === "ready" ? (
						<button type="button" onClick={() => command("play")} className={primaryButton}>
							<Play size={18} fill="currentColor" /> Start now
						</button>
					) : (
						<p className="flex items-center gap-2 text-white/60">
							<Loader2 size={16} className="animate-spin" /> Getting the song ready…
						</p>
					)}
					{!micOn && <p className="text-sm text-white/60">Turn your mic on below to sing along.</p>}
					{online && (
						<p className="flex items-center gap-2 text-sm text-white/60">
							<Headphones size={16} /> Online party: the song plays on your phone. Headphones
							help your mic hear only you.
						</p>
					)}
					<div className="mt-2 w-full max-w-sm text-left">
						<WhosSinging room={room} canToggle={(player) => player.id === me?.id} />
						<p className="mt-2 text-sm text-white/50">
							Tap your name to sing this one or sit it out.
						</p>
					</div>
				</div>
			) : playback?.status === "finished" ? (
				<SongFinished />
			) : showScreen ? (
				<SecondScreen showVideo={showVideo} />
			) : (
				<div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
					<p className="truncate text-2xl">{item.title}</p>
					<p className="text-white/60">Watch the big screen!</p>
				</div>
			)}

			<div className="sticky bottom-0 flex flex-col gap-3 bg-ink-900 px-4 pt-3 pb-6">
				{audioBlocked && (
					<button type="button" onClick={unlockAudio} className={`${primaryButton} w-full`}>
						<Volume2 size={18} /> Tap to hear the song
					</button>
				)}
				{onStage && <PhotoCountdown />}
				{onStage && <TurnCue />}
				{item && <ReactionBar />}
				{micProblem && (
					<p className="flex items-center gap-2 text-sm text-pink">
						<TriangleAlert size={16} className="shrink-0" />
						{location.protocol === "https:" || location.hostname === "localhost"
							? "Couldn't use the mic. Allow microphone access for this site and try again."
							: "Phones only allow the mic on secure (https://) pages. Open the party through an HTTPS link."}
					</p>
				)}
				<div className="flex items-center justify-between gap-3">
					<div className="flex w-24 flex-col">
						<span className="text-xs text-white/60">Your score</span>
						<span className="font-display text-3xl text-brand tabular-nums">
							{onStage && micOn ? score : "-"}
						</span>
					</div>
					<MicButton on={micOn} onToggle={toggleMic} />
					<div className="flex w-24 justify-end">
						{onStage && playback?.status !== "finished" && (
							<button
								type="button"
								onClick={() => command(playing ? "pause" : "play")}
								aria-label={playing ? "Pause" : "Play"}
								className="flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/25 text-white/85 transition hover:border-white hover:text-white">
								{playing ? (
									<Pause size={18} fill="currentColor" />
								) : (
									<Play size={18} fill="currentColor" />
								)}
							</button>
						)}
					</div>
				</div>
				{online && onStage && <MyVolume value={deviceVolume} onChange={setDeviceVolume} />}
				{onStage && playback?.status !== "finished" && (
					<div className="flex items-center justify-center gap-6 text-sm text-white/70">
						<label className="flex items-center gap-2">
							{showScreen ? <Eye size={16} /> : <EyeOff size={16} />} Screen
							<Toggle
								label="Show the lyrics and notes on this phone"
								checked={showScreen}
								onChange={setShowScreen}
							/>
						</label>
						{showScreen && (
							<label className="flex items-center gap-2">
								<Film size={16} /> Video
								<Toggle
									label="Show the video on this phone"
									checked={showVideo}
									onChange={setShowVideo}
								/>
							</label>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

/** After a song: your score from it, and a way to move the party on. */
function SongFinished() {
	const { room, me, socket } = useLobby();
	const { account } = useAccount();
	if (!room?.current) return null;
	const result = room.results.find((r) => r.queueItemId === room.current?.id);
	const mine = result?.scores.find((s) => s.playerId === me?.id);
	const next = room.queue[0];
	const ranked = (result?.scores ?? []).filter((s) => s.sang).sort((a, b) => b.score - a.score);
	const place = ranked.findIndex((s) => s.playerId === me?.id);

	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
			<p className="text-sm font-semibold tracking-[0.3em] text-orange uppercase">Song finished</p>
			<p className="text-3xl">{room.current.title}</p>
			{mine?.sang ? (
				<p className="flex flex-col items-center">
					<span className="text-white/60">Your score</span>
					<span className="font-display text-7xl leading-none text-brand tabular-nums">
						{mine.score}
					</span>
					{room.versus && place !== -1 && ranked.length > 1 && (
						<span className="mt-2 text-lg">
							{place === 0
								? "You won this one!"
								: `You placed ${ordinal(place + 1)} of ${ranked.length}`}
						</span>
					)}
				</p>
			) : (
				<p className="text-white/60">You sat this one out. Check the big screen for the results!</p>
			)}
			{account === null && mine?.sang && (
				<Link to="/party/account" state={{ back: "/party" }} className={`${secondaryButton} text-sm`}>
					<Save size={16} /> Save my scores
				</Link>
			)}
			<button type="button" onClick={() => socket.emit("queue:skip")} className={primaryButton}>
				{next ? "Next song" : "Done"}
				<SkipForward size={16} fill="currentColor" />
			</button>
			<p className="text-sm text-white/50">
				{next ? `Up next: ${next.title}` : "Add more songs from Discover."}
			</p>
		</div>
	);
}

function SecondScreen({ showVideo }: { showVideo: boolean }) {
	const { room } = useLobby();
	const { song, playback, lines, notes, scorer, trail, getTimeMs, getHeardMs, getOctaveShift, singers } = usePhoneSinger();
	const lyricRef = useRef<HTMLParagraphElement>(null);
	const [currentLine, setCurrentLine] = useState(-1);
	const [showNext, setShowNext] = useState(false);
	const playing = playback?.status === "playing";
	const videoRef = useFollowVideo(getTimeMs, playing, showVideo, playback?.rate);
	const nudge = useRef(room?.lyricsNudgeMs ?? 0);
	useEffect(() => {
		nudge.current = room?.lyricsNudgeMs ?? 0;
	}, [room?.lyricsNudgeMs]);

	// Follow the host's clock for the lyrics.
	useEffect(() => {
		let frame = 0;
		const tick = () => {
			const lyricMs = getHeardMs() + LYRIC_LEAD_MS - nudge.current;
			const line = findCurrentLine(lines, lyricMs);
			let shown = line;
			let next = true;
			if (line === -1 || !isSung(lines[line])) {
				const upcoming = lines[line + 1];
				if (upcoming && isSung(upcoming) && upcoming.time - lyricMs <= 3000) shown = line + 1;
				else next = false;
			}
			setCurrentLine(shown);
			setShowNext(next);
			setLyricProgress(lyricRef.current, lineProgress(lines, notes, shown, lyricMs));
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [getHeardMs, lines, notes]);

	if (!room || !song) return null;

	return (
		<div className="relative flex flex-1 flex-col">
			<div className="relative aspect-video w-full overflow-hidden bg-ink-950">
				{showVideo && song.videoSrc && (
					<video
						ref={videoRef}
						src={song.videoSrc}
						muted
						playsInline
						preload="auto"
						className="absolute inset-0 h-full w-full object-cover"
					/>
				)}
				<div className="absolute inset-0 bg-linear-to-b from-ink/60 via-transparent to-ink/80" />
				{notes.length > 0 && (
					<div className="absolute inset-x-0 top-1 h-[55%]">
						<NoteLane notes={notes} scorer={scorer} getTimeMs={getHeardMs} trail={trail} octaveShift={getOctaveShift} />
					</div>
				)}
				<div className="absolute inset-x-0 bottom-2 [&_p:first-child]:text-2xl [&_p:last-child]:text-base">
					<LyricsDisplay
						lines={lines}
						currentLine={currentLine}
						currentRef={lyricRef}
						showNext={showNext}
					/>
				</div>
				{playback?.status === "paused" && (
					<span className="absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-ink/80 px-3 py-1 text-sm">
						Paused
					</span>
				)}
				<ReactionLayer room={room} size="small" />
			</div>
			<Scoreboard singers={singers} versus={room.versus} />
		</div>
	);
}

function Scoreboard({ singers, versus }: { singers: OtherSinger[]; versus: boolean }) {
	const { room } = useLobby();
	if (!room || singers.length === 0) return null;
	const player = (id: string) => room.players.find((p) => p.id === id);

	if (!versus) {
		return (
			<div className="px-5 py-4">
				<TeamMeter score={teamScore(singers)} />
			</div>
		);
	}

	return (
		<div className="px-5 py-4">
			<h2 className="mb-2 text-2xl">Scoreboard</h2>
			<ol className="flex flex-col gap-1.5">
				{[...singers]
					.sort((a, b) => b.score - a.score)
					.map((s) => {
						const who = player(s.playerId);
						if (!who) return null;
						return (
							<li key={s.playerId} className="flex items-center gap-2">
								<PlayerIcon player={who} size={22} />
								<span className={`flex-1 truncate ${s.micOn ? "" : "text-white/40"}`}>
									{who.name}
								</span>
								<span className="font-mono tabular-nums">{s.score}</span>
							</li>
						);
					})}
			</ol>
		</div>
	);
}
