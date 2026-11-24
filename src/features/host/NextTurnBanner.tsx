// "Up next" on the host stage: who sings next, a few seconds before their turn.
import { ALL } from "../parts/parts";
import type { RoomState } from "../../../shared/events";
import { PlayerIcon } from "../lobby/ui";

export function NextTurnBanner({ part, seconds, room }: { part: string; seconds: number; room: RoomState }) {
	const pill = "flex items-center gap-2 rounded-full bg-sunny px-6 py-2.5 text-2xl font-semibold text-ink md:text-4xl";
	if (part === ALL) return <p className={pill}>Everyone, chorus in {seconds}…</p>;
	const player = room.players.find((p) => p.id === part);
	if (!player) return null;
	return (
		<p className={pill}>
			<PlayerIcon player={player} size={40} />
			Up next: {player.name} in {seconds}…
		</p>
	);
}
