// Guess the Song on a Pocket Mic: the buzzer, then the phone listens for the lyrics.
import { useCallback, useEffect, useRef, useState } from "react";
import { Disc3, Lock, Mic, Volume2 } from "lucide-react";
import type { RoomState } from "../../../shared/events";
import { QUIZ_POINTS, type QuizState } from "../../../shared/quiz";
import { SongCover } from "../../components/SongCover";
import { primaryButton } from "../../components/styles";
import { serverNow } from "../../lib/serverClock";
import { PlayerIcon } from "../lobby/ui";
import { useLobby } from "../lobby/useLobby";
import { QuizScores } from "./QuizStage";
import { canListen, listen } from "./speech";
import { useClip } from "./useClip";
import { usePhoneSinger } from "../phone/usePhoneSinger";

// Stop listening if the buzz isn't ours by now (someone else was first).
const BUZZ_WAIT_MS = 1500;
// The answer goes in this long before time's up, so it arrives in time.
const SEND_EARLY_MS = 400;
const TICK_MS = 200;

const PROBLEMS: Record<string, string> = {
	"not-allowed": "Allow the microphone for this site to answer.",
	"service-not-allowed": "Allow the microphone for this site to answer.",
	"audio-capture": "Couldn't use the microphone.",
	network: "Speech recognition needs an internet connection.",
	"language-not-supported": "This phone can't listen in the song's language.",
};

/** Buzzes in and listens; what was heard goes to the server when you're done or time's up. */
function useAnswer(quiz: QuizState, meId: string) {
	const { socket } = useLobby();
	const [listening, setListening] = useState(false);
	const [heard, setHeard] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const stopListening = useRef<(() => void) | null>(null);
	const heardRef = useRef("");

	const stop = useCallback(() => {
		stopListening.current?.();
		stopListening.current = null;
		setListening(false);
	}, []);

	const buzz = () => {
		socket.emit("quiz:buzz");
		navigator.vibrate?.(50);
		heardRef.current = "";
		setHeard("");
		setProblem(null);
		// Can't listen here: the host judges by ear. Ignored by the server if the buzz wasn't ours.
		if (!canListen) {
			socket.emit("quiz:ask-host");
			return;
		}
		// Started from the tap, so the browser lets it use the mic.
		stopListening.current = listen(
			quiz.language,
			(text) => {
				heardRef.current = text;
				setHeard(text);
			},
			(error) => {
				setProblem(PROBLEMS[error] ?? `Couldn't hear you (${error}).`);
				socket.emit("quiz:ask-host");
			},
		);
		setListening(true);
	};

	const send = useCallback(() => {
		socket.emit("quiz:answer", heardRef.current);
		stop();
	}, [socket, stop]);

	const mine = quiz.phase === "answering" && quiz.buzz?.playerId === meId;
	const until = mine ? (quiz.buzz?.until ?? null) : null;
	const judged = mine && quiz.buzz?.judge === true;
	const waiting = quiz.phase === "clip" && !quiz.buzz;

	// Someone else got the buzz, or the round moved on.
	useEffect(() => {
		if (!listening || (mine && !judged)) return;
		const timer = window.setTimeout(stop, waiting ? BUZZ_WAIT_MS : 0);
		return () => window.clearTimeout(timer);
	}, [listening, mine, judged, waiting, stop]);

	useEffect(() => {
		if (!until || judged) return;
		const timer = window.setTimeout(send, Math.max(0, until - serverNow() - SEND_EARLY_MS));
		return () => window.clearTimeout(timer);
	}, [until, judged, send]);

	useEffect(() => () => stopListening.current?.(), []);

	return { buzz, send, heard, problem, mine, judged, until };
}

function useSecondsLeft(until: number | null) {
	const [now, setNow] = useState(serverNow);
	useEffect(() => {
		if (!until) return;
		const timer = window.setInterval(() => setNow(serverNow()), TICK_MS);
		return () => window.clearInterval(timer);
	}, [until]);
	return until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
}

export function PhoneQuiz({ room, quiz, meId }: { room: RoomState; quiz: QuizState; meId: string }) {
	const answer = useAnswer(quiz, meId);
	const seconds = useSecondsLeft(answer.until);
	// Online, each phone plays the clip itself.
	const { deviceVolume } = usePhoneSinger();
	const clip = useClip(quiz, room.audio.volume * deviceVolume);
	const player = (id: string | null | undefined) => room.players.find((p) => p.id === id);
	const lockedOut = quiz.lockedOut.includes(meId);
	const myLast = quiz.lastAnswer?.playerId === meId ? quiz.lastAnswer : null;
	const buzzer = player(quiz.buzz?.playerId);

	return (
		<div className="flex min-h-full flex-col gap-6 p-6 text-center">
			{room.online && clip.audio}
			<div className="flex items-center justify-between text-sm">
				<span className="flex items-center gap-2 font-semibold tracking-[0.2em] text-orange uppercase">
					<Disc3 size={16} /> Guess the Song
				</span>
				{quiz.phase !== "done" && (
					<span className="font-display text-lg">
						Song {quiz.round}/{quiz.rounds}
					</span>
				)}
			</div>

			<div className="flex flex-1 flex-col items-center justify-center gap-5">
				{quiz.phase === "clip" &&
					(lockedOut ? (
						<>
							<Lock size={56} className="text-white/40" />
							<p className="text-2xl">Not quite!</p>
							{myLast?.judged ? (
								<p className="text-white/60">The host said no.</p>
							) : (
								myLast?.text && <p className="text-white/60">We heard "{myLast.text}"</p>
							)}
							<p className="text-white/60">You can try again on the next song.</p>
						</>
					) : (
						<>
							<p className="text-white/70">
								Clip {quiz.stage + 1} · worth {QUIZ_POINTS[quiz.stage]} points
							</p>
							<button
								type="button"
								onClick={answer.buzz}
								className="flex size-52 cursor-pointer items-center justify-center rounded-full bg-brand font-display text-5xl text-white shadow-2xl shadow-pink/40 transition select-none active:scale-95">
								BUZZ!
							</button>
							<p className="text-white/60">
								{canListen
									? "Know it? Buzz, then sing or say the lyrics."
									: "Know it? Buzz, then sing it out loud. This phone can't listen, so the host will judge."}
							</p>
						</>
					))}

				{quiz.phase === "answering" &&
					(answer.judged ? (
						<>
							<span className="flex size-24 animate-pulse items-center justify-center rounded-full bg-brand">
								<Mic size={44} />
							</span>
							<p className="text-3xl">Sing it out loud!</p>
							<p className="font-display text-6xl text-brand tabular-nums">{seconds}</p>
							<p className="max-w-xs text-white/70">
								{answer.problem ? `${answer.problem} ` : ""}The host is listening and will judge.
							</p>
						</>
					) : answer.mine ? (
						<>
							<span className="flex size-24 animate-pulse items-center justify-center rounded-full bg-brand">
								<Mic size={44} />
							</span>
							<p className="text-3xl">Sing it!</p>
							<p className="font-display text-6xl text-brand tabular-nums">{seconds}</p>
							<p className="min-h-12 max-w-xs text-lg text-white/80">
								{answer.problem ?? (answer.heard ? `"${answer.heard}"` : "Listening…")}
							</p>
							<button type="button" onClick={answer.send} className={primaryButton}>
								Done
							</button>
						</>
					) : (
						<>
							{buzzer && <PlayerIcon player={buzzer} size={72} />}
							<p className="text-2xl">{buzzer?.name ?? "Someone"} buzzed in!</p>
							<p className="text-white/60">Wait for your turn…</p>
						</>
					))}

				{quiz.phase === "reveal" && quiz.reveal && (
					<>
						<SongCover
							songId={quiz.reveal.songId}
							hasCover={quiz.reveal.cover}
							iconSize={40}
							className="size-40 rounded-2xl shadow-xl shadow-black/40"
						/>
						<div>
							<p className="text-3xl">{quiz.reveal.title}</p>
							<p className="text-white/60">{quiz.reveal.artist}</p>
						</div>
						<p className="text-xl">
							{quiz.reveal.winner === meId
								? `You got it! +${quiz.reveal.points}`
								: quiz.reveal.winner
									? `${player(quiz.reveal.winner)?.name ?? "Someone"} got it.`
									: "No one got it."}
						</p>
					</>
				)}

				{quiz.phase === "done" && (
					<div className="flex w-full flex-col gap-4">
						<p className="text-4xl">Final scores</p>
						<QuizScores room={room} quiz={quiz} large />
						<p className="text-white/60">Back to karaoke when the host is ready.</p>
					</div>
				)}
			</div>

			{room.online && clip.blocked && (
				<button type="button" onClick={clip.unblock} className={`${primaryButton} self-center`}>
					<Volume2 size={18} /> Tap to hear the clip
				</button>
			)}
			{quiz.phase !== "done" && (
				<p className="text-white/70">
					Your points: <span className="font-display text-2xl text-brand">{quiz.scores[meId] ?? 0}</span>
				</p>
			)}
		</div>
	);
}
