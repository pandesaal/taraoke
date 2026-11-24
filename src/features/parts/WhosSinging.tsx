// "Who's singing?": picks the singers for the next song and shows the order their verses are dealt in.
import { Check, Shuffle } from "lucide-react";
import type { Part } from "./parts";
import { ALL } from "./parts";
import type { Player, RoomState } from "../../../shared/events";
import { useLobby } from "../lobby/useLobby";
import { PlayerIcon } from "../lobby/ui";

interface WhosSingingProps {
	room: RoomState;
	/** Who this device may pick or unpick. The host can change anyone; a phone only itself. */
	canToggle: (player: Player) => boolean;
	size?: "large" | "small";
}

export function WhosSinging({ room, canToggle, size = "small" }: WhosSingingProps) {
	const { socket } = useLobby();
	const lineup = room.lineup;
	if (!lineup) return null;
	const guests = room.players.filter((p) => p.role === "singer");
	const order = lineup.singers;
	// Picked singers first, in the order they'll sing; the rest after.
	const shown = [
		...order.map((id) => guests.find((p) => p.id === id)).filter((p): p is Player => Boolean(p)),
		...guests.filter((p) => !order.includes(p.id)),
	];
	const large = size === "large";

	return (
		<section className="flex w-full flex-col gap-3" aria-label="Who's singing">
			<div className="flex items-center justify-between gap-3">
				<h2 className={large ? "text-3xl" : "text-2xl"}>Who's singing?</h2>
				<button
					type="button"
					onClick={() => socket.emit("lineup:shuffle")}
					disabled={order.length < 2}
					className="flex cursor-pointer items-center gap-2 rounded-full border border-white/25 px-4 py-1.5 text-sm font-semibold text-white/85 transition hover:border-white hover:text-white disabled:cursor-default disabled:opacity-40">
					<Shuffle size={16} /> Reshuffle
				</button>
			</div>
			{guests.length === 0 ? (
				<p className="text-white/60">No one's joined yet. Scan the QR code to sing!</p>
			) : (
				<ul className={`grid gap-2 ${large ? "grid-cols-2" : "grid-cols-1"}`}>
					{shown.map((player) => {
						const turn = order.indexOf(player.id);
						const picked = turn !== -1;
						const editable = canToggle(player);
						return (
							<li key={player.id}>
								<button
									type="button"
									onClick={() => socket.emit("lineup:toggle", player.id)}
									disabled={!editable}
									aria-pressed={picked}
									className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition ${
										picked ? "bg-white/10" : "bg-transparent text-white/40"
									} ${editable ? "cursor-pointer hover:bg-white/15" : "cursor-default"}`}>
									<span className="w-5 text-center font-display text-white/70">{picked ? turn + 1 : ""}</span>
									<PlayerIcon player={player} size={large ? 32 : 26} />
									<span className={`flex-1 truncate ${large ? "text-xl" : ""}`}>
										{player.name}
										{!player.connected && " (away)"}
									</span>
									{editable && (
										<span
											className={`flex size-6 items-center justify-center rounded-full border ${
												picked ? "border-transparent bg-brand" : "border-white/30"
											}`}>
											{picked && <Check size={14} strokeWidth={3} />}
										</span>
									)}
								</button>
							</li>
						);
					})}
				</ul>
			)}
			{guests.length > 0 && order.length === 0 && (
				<p className="text-sm text-white/60">Nobody's picked, so everyone can just watch this one.</p>
			)}
		</section>
	);
}

/** Who's singing the line on screen: one singer, or everyone for the chorus. */
export function PartSinger({ part, room, size = "normal" }: { part: Part | undefined; room: RoomState; size?: "normal" | "stage" }) {
	if (!part) return null;
	const stage = size === "stage";
	const pill = `flex items-center gap-2 rounded-full bg-ink/70 font-semibold backdrop-blur ${
		stage ? "px-6 py-2.5 text-2xl md:text-4xl" : "px-4 py-1.5 text-lg"
	}`;
	const icon = stage ? 40 : 26;
	if (part === ALL) {
		const singers = room.lineup?.singers ?? [];
		if (singers.length < 2) return null;
		return (
			<p className={pill}>
				<span className="flex -space-x-2">
					{singers.map((id) => {
						const player = room.players.find((p) => p.id === id);
						return player && <PlayerIcon key={id} player={player} size={icon} />;
					})}
				</span>
				Everyone!
			</p>
		);
	}
	const player = room.players.find((p) => p.id === part);
	if (!player) return null;
	return (
		<p className={pill}>
			<PlayerIcon player={player} size={icon} />
			<span style={{ color: player.color }}>{player.name}</span>
		</p>
	);
}
