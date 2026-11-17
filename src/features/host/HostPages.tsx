// The Host Display's pages over the stage: Discover, Queue and Party Settings.
import { useState } from "react";
import { useNavigate } from "react-router";
import { Camera, Trash2, UserPlus } from "lucide-react";
import { Link } from "react-router";
import { secondaryButton } from "../../components/styles";
import { InviteFriendsModal } from "../social/InviteFriendsModal";
import { joinUrl } from "../../lib/device";
import { JoinQr } from "../lobby/JoinQr";
import { ConfirmModal, PlayerIcon, Toggle } from "../lobby/ui";
import { useLobby } from "../lobby/useLobby";
import { NowSinging, UpNext } from "../queue/QueueList";
import { SongPicker } from "../queue/SongPicker";
import { PartyStandings } from "../scores/Standings";
import { AudioSettingsPanel } from "../audio/AudioSettings";

const page = "mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6";

export function HostDiscover() {
	return (
		<main className={page}>
			<h1 className="text-5xl">Discover</h1>
			<SongPicker />
		</main>
	);
}

export function HostQueue() {
	const { room } = useLobby();
	if (!room) return null;
	return (
		<main className={`${page} max-w-3xl`}>
			<NowSinging room={room} />
			{room.clipCount > 0 && (
				<Link to="../highlights" relative="path" className={`${secondaryButton} self-start`}>
					<Camera size={16} /> Watch highlights ({room.clipCount})
				</Link>
			)}
			<UpNext room={room} />
			<PartyStandings room={room} />
		</main>
	);
}

export function HostAudio() {
	const { room } = useLobby();
	if (!room) return null;
	return (
		<main className={page}>
			<AudioSettingsPanel room={room} />
		</main>
	);
}

export function HostSettings() {
	const { room, me, socket, leave } = useLobby();
	const navigate = useNavigate();
	const [name, setName] = useState(room?.name ?? "");
	const [ending, setEnding] = useState(false);
	const [inviting, setInviting] = useState(false);
	if (!room) return null;

	const guests = room.players.filter((p) => p.role === "singer");

	return (
		<main className={`${page} md:flex-row md:items-start md:gap-12`}>
			<div className="flex flex-1 flex-col gap-6">
				<h1 className="text-5xl">Party Settings</h1>

				<label className="flex max-w-sm flex-col gap-2">
					<span>Party Name (optional)</span>
					<input
						value={name}
						onChange={(event) => setName(event.target.value)}
						onBlur={() => name.trim() && name !== room.name && socket.emit("room:settings", { name })}
						onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
						maxLength={24}
						placeholder="My Party 1…"
						className="w-full rounded-full bg-ink-600 px-5 py-2 text-white outline-none placeholder:text-white/40 focus:ring-2 focus:ring-magenta"
					/>
				</label>

				<section className="flex flex-col gap-2">
					<h2 className="font-sans text-base">
						Participant List ({guests.length}/{room.mode === "solo" ? 1 : room.guestLimit})
					</h2>
					<div className="rounded-2xl bg-ink-700 p-5">
						{guests.length === 0 ? (
							<p className="text-white/50">No one's joined yet. Share the QR code!</p>
						) : (
							<ul className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
								{guests.map((player) => (
									<li key={player.id} className="flex items-center gap-2">
										<PlayerIcon player={player} size={24} />
										<span className={`truncate ${player.connected ? "" : "text-white/40"}`}>
											{player.name}
											{!player.connected && " (away)"}
										</span>
										<button
											type="button"
											onClick={() => confirm(`Remove ${player.name} from the party?`) && socket.emit("room:kick", player.id)}
											aria-label={`Remove ${player.name}`}
											className="cursor-pointer rounded-full p-1.5 text-white/50 transition hover:text-pink">
											<Trash2 size={16} />
										</button>
									</li>
								))}
							</ul>
						)}
					</div>
				</section>

				<section className="flex flex-col gap-2">
					<div className="flex items-center gap-3">
						<span>Versus Mode</span>
						<Toggle
							label="Versus Mode"
							checked={room.versus}
							onChange={(versus) => socket.emit("room:settings", { versus })}
						/>
					</div>
					<p className="max-w-md text-sm text-white/60">
						When turned on: individual scores and point rankings become visible. When off, everyone shares one
						score.
					</p>
				</section>

				<section className="flex flex-col gap-2">
					<div className="flex items-center gap-3">
						<span>Record Highlights</span>
						<Toggle
							label="Record highlights"
							checked={room.highlights}
							onChange={(highlights) => socket.emit("room:settings", { highlights })}
						/>
					</div>
					<p className="max-w-md text-sm text-white/60">
						This screen's camera records the choruses, with a 3-2-1 first so everyone can get ready. Watching them
						is free; downloading is Premium.
					</p>
				</section>

				{me?.role === "host" && (
					<button
						type="button"
						onClick={() => setEnding(true)}
						className="w-fit cursor-pointer rounded-full bg-flame px-6 py-2 font-semibold transition hover:brightness-110">
						End Party
					</button>
				)}
				{ending && (
					<ConfirmModal
						title="End the party?"
						message={<>This ends "{room.name}" for everyone and takes this screen back to choosing how to play.</>}
						confirmLabel="End party"
						onConfirm={() => {
							leave();
							navigate("/");
						}}
						onClose={() => setEnding(false)}
					/>
				)}
			</div>

			<div className="flex flex-col items-center gap-3 self-center md:self-start">
				<JoinQr url={joinUrl(room.pin)} pin={room.pin} size={220} />
				<p className="text-sm text-white/80">Share this QR for people to join the party.</p>
				<button type="button" onClick={() => setInviting(true)} className={secondaryButton}>
					<UserPlus size={16} /> Invite friends
				</button>
				{inviting && <InviteFriendsModal pin={room.pin} onClose={() => setInviting(false)} />}
			</div>
		</main>
	);
}
