// Tells the singer when it's their turn: "Get ready" a few seconds before their
// verse, "Your turn!" during it (with a buzz), "Everyone sings!" for the chorus,
// and whose turn it is otherwise.
import { useEffect, useState } from "react";
import { Mic, Users } from "lucide-react";
import { findCurrentLine } from "../lyrics/useLyrics";
import { PlayerIcon } from "../lobby/ui";
import { useLobby } from "../lobby/useLobby";
import { ALL } from "../parts/parts";
import { usePhoneSinger } from "./usePhoneSinger";

// "Get ready" shows this long before your verse.
const READY_MS = 5000;
const REFRESH_MS = 200;
const BUZZ_MS = 150;

type Cue =
	| { kind: "mine" }
	| { kind: "all" }
	| { kind: "ready"; inS: number }
	| { kind: "other"; playerId: string };

const sameCue = (a: Cue | null, b: Cue | null) => JSON.stringify(a) === JSON.stringify(b);

export function TurnCue() {
	const { room, me } = useLobby();
	const { lines, parts, playback, getHeardMs } = usePhoneSinger();
	const [cue, setCue] = useState<Cue | null>(null);
	const active = parts !== null && (playback?.status === "playing" || playback?.status === "paused");

	useEffect(() => {
		if (!active || !parts) return;
		let previous: Cue | null = null;
		const timer = window.setInterval(() => {
			const timeMs = getHeardMs();
			const line = findCurrentLine(lines, timeMs);
			const part = line >= 0 ? parts[line] : null;
			let next: Cue | null = null;
			if (part === me?.id) next = { kind: "mine" };
			else if (part === ALL) next = { kind: "all" };
			else {
				// Your next verse, if it's coming up soon.
				const upcoming = parts.findIndex((p, i) => i > line && p === me?.id);
				const untilMs = upcoming === -1 ? Infinity : lines[upcoming].time - timeMs;
				if (untilMs <= READY_MS) next = { kind: "ready", inS: Math.max(1, Math.ceil(untilMs / 1000)) };
				else if (part) next = { kind: "other", playerId: part };
			}
			if (next?.kind === "mine" && previous?.kind !== "mine") navigator.vibrate?.(BUZZ_MS);
			previous = next;
			setCue((current) => (sameCue(current, next) ? current : next));
		}, REFRESH_MS);
		return () => window.clearInterval(timer);
	}, [active, parts, lines, me?.id, getHeardMs]);

	if (!active || !cue || !room) return null;

	const pill = "flex items-center justify-center gap-2 rounded-full px-4 py-2 text-center font-semibold";
	if (cue.kind === "mine")
		return (
			<p role="status" className={`${pill} animate-pop-in bg-brand font-display text-2xl tracking-wide`}>
				<Mic size={22} strokeWidth={2.5} /> Your turn!
			</p>
		);
	if (cue.kind === "all")
		return (
			<p role="status" className={`${pill} bg-magenta/30 text-lg`}>
				<Users size={18} /> Everyone sings!
			</p>
		);
	if (cue.kind === "ready")
		return (
			<p role="status" className={`${pill} bg-sunny text-lg text-ink`}>
				Get ready: your turn in {cue.inS}…
			</p>
		);
	const player = room.players.find((p) => p.id === cue.playerId);
	if (!player) return null;
	return (
		<p role="status" className={`${pill} bg-white/10 text-white/80`}>
			<PlayerIcon player={player} size={22} />
			{player.name}'s turn
		</p>
	);
}
