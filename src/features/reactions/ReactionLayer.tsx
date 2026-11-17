// Emoji reactions floating up over the stage.
import { useEffect, useState, type CSSProperties } from "react";
import type { Reaction, RoomState } from "../../../shared/events";
import { PlayerIcon } from "../lobby/ui";
import { useLobby } from "../lobby/useLobby";

// Older ones are dropped past this, so spamming can't flood the page.
const MAX_SHOWN = 60;

interface Floating {
	key: number;
	emoji: Reaction;
	playerId: string;
	/** Percent across the screen. */
	x: number;
	drift: number;
}

let nextKey = 0;

export function ReactionLayer({ room, size = "large" }: { room: RoomState; size?: "large" | "small" }) {
	const { socket } = useLobby();
	const [floating, setFloating] = useState<Floating[]>([]);

	useEffect(() => {
		const onReaction = ({ playerId, emoji }: { playerId: string; emoji: Reaction }) => {
			const item = { key: nextKey++, emoji, playerId, x: 5 + Math.random() * 90, drift: (Math.random() - 0.5) * 120 };
			setFloating((current) => [...current.slice(-(MAX_SHOWN - 1)), item]);
		};
		socket.on("reaction", onReaction);
		return () => {
			socket.off("reaction", onReaction);
		};
	}, [socket]);

	const large = size === "large";
	return (
		<div aria-hidden className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
			{floating.map((item) => {
				const player = room.players.find((p) => p.id === item.playerId);
				return (
					<span
						key={item.key}
						onAnimationEnd={() => setFloating((current) => current.filter((f) => f.key !== item.key))}
						className="absolute bottom-4 flex animate-float-up flex-col items-center"
						style={{ left: `${item.x}%`, "--drift": `${item.drift}px` } as CSSProperties}>
						<span className={large ? "text-6xl" : "text-4xl"}>{item.emoji}</span>
						{large && player && <PlayerIcon player={player} size={22} />}
					</span>
				);
			})}
		</div>
	);
}
