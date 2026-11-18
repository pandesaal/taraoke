// Guess the Song on the Host Display: plays the clips and shows the round, buzzes, reveals and scores.
import { useEffect, useRef, useState } from "react";
import { Check, Crown, Disc3, Eye, Lock, Mic, Play, X } from "lucide-react";
import type { Player, RoomState } from "../../../shared/events";
import { QUIZ_POINTS, QUIZ_ROUNDS, type QuizState } from "../../../shared/quiz";
import { SongCover } from "../../components/SongCover";
import { primaryButton, secondaryButton } from "../../components/styles";
import { serverNow } from "../../lib/serverClock";
import { fileUrl } from "../../songs/library";
import { Modal, PlayerIcon } from "../lobby/ui";
import { useLobby } from "../lobby/useLobby";

const TICK_MS = 100;

/** Server time, updated every tick. */
function useServerNow() {
	const [now, setNow] = useState(serverNow);
	useEffect(() => {
		const timer = window.setInterval(() => setNow(serverNow()), TICK_MS);
		return () => window.clearInterval(timer);
	}, []);
	return now;
}

const secondsLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000));

export function QuizStartModal({ onStarted, onClose }: { onStarted: () => void; onClose: () => void }) {
	const { socket } = useLobby();
	const [rounds, setRounds] = useState<number>(QUIZ_ROUNDS[0]);
	const [starting, setStarting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const start = () => {
		setStarting(true);
		setError(null);
		socket.emit("quiz:start", { rounds }, (result) => {
			setStarting(false);
			if (result.ok) onStarted();
			else setError(result.error);
		});
	};

	return (
		<Modal title="Guess the Song" onClose={onClose}>
			<p className="text-white/70">
				The backing track plays, a little longer each time. Buzz in on your phone and sing or say the lyrics.
			</p>
			<p className="mt-5 mb-2 text-sm text-white/70">Songs</p>
			<div className="flex gap-2">
				{QUIZ_ROUNDS.map((count) => (
					<button
						key={count}
						type="button"
						onClick={() => setRounds(count)}
						aria-pressed={rounds === count}
						className={`flex-1 cursor-pointer rounded-full py-2 font-display text-2xl transition ${
							rounds === count ? "bg-brand text-white" : "bg-ink-600 text-white/70 hover:text-white"
						}`}>
						{count}
					</button>
				))}
			</div>
			{error && <p className="mt-4 text-sm text-pink">{error}</p>}
			<button type="button" onClick={start} disabled={starting} className={`${primaryButton} mt-6 w-full`}>
				<Play size={16} fill="currentColor" /> {starting ? "Picking songs…" : "Start"}
			</button>
		</Modal>
	);
}

/** Plays the instrumental clip when the server says, and stops it when it's over or someone buzzes. */
function useClip(quiz: QuizState, volume: number) {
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
			void audio.play();
		}
	};

	return { audio: <audio ref={audioRef} src={fileUrl(songId, "bgm")} preload="auto" />, blocked, unblock };
}

export function QuizStage({ room, quiz }: { room: RoomState; quiz: QuizState }) {
	const { socket } = useLobby();
	const now = useServerNow();
	const clip = useClip(quiz, room.audio.volume);
	const player = (id: string | null | undefined) => room.players.find((p) => p.id === id);
	const stop = () => socket.emit("quiz:stop");

	return (
		<div className="absolute inset-0 z-20 flex flex-col bg-ink-900">
			{clip.audio}
			<header className="flex items-center justify-between gap-4 px-6 pt-5">
				<p className="flex items-center gap-2 text-sm font-semibold tracking-[0.3em] text-orange uppercase">
					<Disc3 size={18} /> Guess the Song
				</p>
				<div className="flex items-center gap-4">
					{quiz.phase !== "done" && (
						<span className="font-display text-2xl tabular-nums">
							Song {quiz.round}/{quiz.rounds}
						</span>
					)}
					<button type="button" onClick={stop} className={secondaryButton}>
						<X size={16} /> Stop
					</button>
				</div>
			</header>

			<main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
				{quiz.phase === "clip" && <ClipView quiz={quiz} now={now} player={player} />}
				{quiz.phase === "answering" && quiz.buzz && (
					<AnsweringView
						buzzer={player(quiz.buzz.playerId)}
						seconds={secondsLeft(quiz.buzz.until, now)}
						judge={quiz.buzz.judge}
					/>
				)}
				{quiz.phase === "reveal" && quiz.reveal && (
					<RevealView
						reveal={quiz.reveal}
						winner={player(quiz.reveal.winner)}
						seconds={quiz.nextAt ? secondsLeft(quiz.nextAt, now) : null}
						last={quiz.round === quiz.rounds}
					/>
				)}
				{quiz.phase === "done" && (
					<div className="flex w-full max-w-lg flex-col gap-6">
						<h2 className="text-5xl">Final scores</h2>
						<QuizScores room={room} quiz={quiz} large />
						<button type="button" onClick={stop} className={`${primaryButton} self-center`}>
							Back to karaoke
						</button>
					</div>
				)}
				{clip.blocked && (
					<button type="button" onClick={clip.unblock} className={primaryButton}>
						<Play size={16} fill="currentColor" /> Click to hear the clip
					</button>
				)}
			</main>

			{quiz.phase !== "done" && (
				<footer className="px-6 pb-6">
					<QuizScores room={room} quiz={quiz} />
				</footer>
			)}
		</div>
	);
}

function ClipView({ quiz, now, player }: { quiz: QuizState; now: number; player: (id: string) => Player | undefined }) {
	const { clip, stage, lastAnswer } = quiz;
	const elapsed = now - clip.at;
	const progress = Math.min(1, Math.max(0, elapsed / clip.lengthMs));
	const missed = lastAnswer && !lastAnswer.correct ? player(lastAnswer.playerId) : undefined;
	return (
		<>
			<Disc3 size={120} className={`text-orange ${elapsed >= 0 && progress < 1 ? "animate-spin" : "opacity-60"}`} />
			<div>
				<p className="font-display text-4xl">
					{elapsed < 0 ? "Get ready…" : progress < 1 ? "Listen…" : "Buzz in now!"}
				</p>
				<p className="mt-1 text-white/60">
					Clip {stage + 1}: {clip.lengthMs / 1000} seconds, worth {QUIZ_POINTS[stage]} points
				</p>
			</div>
			<div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-white/15">
				<div className="h-full rounded-full bg-brand" style={{ width: `${progress * 100}%` }} />
			</div>
			<p className="flex items-center gap-2 text-lg text-white/80">
				<Mic size={18} className="text-magenta" /> Know it? Buzz in on your phone.
			</p>
			{missed && lastAnswer && (
				<p className="flex items-center gap-2 rounded-full bg-ink-700 px-4 py-2 text-sm">
					<PlayerIcon player={missed} size={22} />
					{lastAnswer.judged ? (
						<>{missed.name} didn't get it.</>
					) : lastAnswer.text ? (
						<>
							{missed.name}: "{lastAnswer.text}" isn't it.
						</>
					) : (
						<>{missed.name} ran out of time.</>
					)}
				</p>
			)}
		</>
	);
}

function AnsweringView({ buzzer, seconds, judge }: { buzzer: Player | undefined; seconds: number; judge: boolean }) {
	const name = buzzer?.name ?? "Someone";
	return (
		<div key={buzzer?.id} className="flex animate-pop-in flex-col items-center gap-5">
			{buzzer && <PlayerIcon player={buzzer} size={judge ? 96 : 120} />}
			<p className="text-5xl">{name} buzzed in!</p>
			<p className="text-xl text-white/70">
				{judge ? `${name}'s phone can't listen, so you judge. Did they sing the right song?` : "Sing or say the lyrics…"}
			</p>
			<p className="font-display text-7xl text-brand tabular-nums">{seconds}</p>
			{judge && <JudgePanel />}
		</div>
	);
}

/** The host's ✓/✗, with the answer hidden until held, since everyone can see this screen. */
function JudgePanel() {
	const { socket } = useLobby();
	const [song, setSong] = useState<{ title: string; artist: string } | null>(null);
	const [peeking, setPeeking] = useState(false);
	const peek = () => {
		setPeeking(true);
		if (!song) socket.emit("quiz:peek", setSong);
	};
	const hide = () => setPeeking(false);
	const judge = (correct: boolean) => socket.emit("quiz:judge", correct);

	return (
		<div className="flex flex-col items-center gap-4">
			<div className="flex gap-4">
				<button
					type="button"
					onClick={() => judge(true)}
					className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-emerald-500 px-8 py-3 text-xl font-semibold text-white transition hover:brightness-110">
					<Check size={24} strokeWidth={3} /> Right
				</button>
				<button
					type="button"
					onClick={() => judge(false)}
					className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-flame px-8 py-3 text-xl font-semibold text-white transition hover:brightness-110">
					<X size={24} strokeWidth={3} /> Wrong
				</button>
			</div>
			<button
				type="button"
				onPointerDown={peek}
				onPointerUp={hide}
				onPointerLeave={hide}
				onKeyDown={(event) => event.key === " " && peek()}
				onKeyUp={hide}
				className="inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-1.5 text-sm text-white/60 ring-1 ring-white/20 select-none hover:text-white">
				<Eye size={16} />
				{peeking && song ? [song.title, song.artist].filter(Boolean).join(" · ") : "Hold to see the answer"}
			</button>
		</div>
	);
}

function RevealView({
	reveal,
	winner,
	seconds,
	last,
}: {
	reveal: NonNullable<QuizState["reveal"]>;
	winner: Player | undefined;
	seconds: number | null;
	last: boolean;
}) {
	return (
		<div className="flex animate-pop-in flex-col items-center gap-5">
			<SongCover
				songId={reveal.songId}
				hasCover={reveal.cover}
				iconSize={56}
				className="size-56 rounded-2xl shadow-xl shadow-black/40"
			/>
			<div>
				<h2 className="text-5xl">{reveal.title}</h2>
				<p className="mt-1 text-xl text-white/70">{reveal.artist}</p>
			</div>
			{winner ? (
				<p className="flex items-center gap-3 text-2xl">
					<PlayerIcon player={winner} size={36} /> {winner.name} got it!
					<span className="font-display text-3xl text-brand">+{reveal.points}</span>
				</p>
			) : (
				<p className="text-2xl text-white/70">No one got it.</p>
			)}
			{seconds !== null && (
				<p className="text-sm text-white/50">
					{last ? "Final scores" : "Next song"} in {seconds}
				</p>
			)}
		</div>
	);
}

/** Quiz points, highest first; players locked out of this song are dimmed. */
export function QuizScores({ room, quiz, large = false }: { room: RoomState; quiz: QuizState; large?: boolean }) {
	const rows = room.players
		.filter((p) => p.role === "singer" && (p.connected || p.id in quiz.scores))
		.map((p) => ({ player: p, points: quiz.scores[p.id] ?? 0 }))
		.sort((a, b) => b.points - a.points);
	if (!rows.length) return null;
	const top = rows[0].points;

	if (large)
		return (
			<ol className="flex flex-col gap-2 text-left">
				{rows.map(({ player, points }, rank) => (
					<li key={player.id} className="flex items-center gap-3 rounded-xl px-2 py-1 text-xl">
						<span className="w-5 text-center font-display text-white/70">{rank + 1}</span>
						<PlayerIcon player={player} size={32} />
						<span className="flex-1 truncate">{player.name}</span>
						{points > 0 && points === top && <Crown size={20} className="text-sunny" />}
						<span className="w-16 text-right font-display text-2xl text-brand tabular-nums">{points}</span>
					</li>
				))}
			</ol>
		);

	return (
		<ul className="flex flex-wrap items-center justify-center gap-3">
			{rows.map(({ player, points }) => {
				const locked = quiz.phase !== "reveal" && quiz.lockedOut.includes(player.id);
				return (
					<li
						key={player.id}
						title={locked ? `${player.name} can't buzz again this song` : undefined}
						className={`flex items-center gap-2 rounded-full bg-ink-700 py-1 pr-4 pl-1 ${locked ? "opacity-40" : ""}`}>
						<PlayerIcon player={player} size={28} />
						<span className="max-w-32 truncate">{player.name}</span>
						{locked && <Lock size={14} />}
						<span className="font-display text-xl text-brand tabular-nums">{points}</span>
					</li>
				);
			})}
		</ul>
	);
}
