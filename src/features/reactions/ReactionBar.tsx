// A row of emoji buttons for reacting to whoever's singing.
import { REACTIONS } from "../../../shared/events";
import { useLobby } from "../lobby/useLobby";

export function ReactionBar() {
	const { socket } = useLobby();
	return (
		<div className="flex items-center justify-between gap-1" role="group" aria-label="React">
			{REACTIONS.map((emoji) => (
				<button
					key={emoji}
					type="button"
					onClick={() => socket.emit("reaction:send", emoji)}
					aria-label={`React ${emoji}`}
					className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-white/10 text-2xl transition select-none active:scale-90 hover:bg-white/20">
					{emoji}
				</button>
			))}
		</div>
	);
}
