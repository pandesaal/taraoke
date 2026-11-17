// Friends' live parties and your invites, with Join buttons.
import { useLocation } from "react-router";
import { Loader2, Radio, X } from "lucide-react";
import { primaryButton } from "../../components/styles";
import { Avatar } from "../account/Avatar";
import { useLobby } from "../lobby/useLobby";
import { useJoinParty } from "./useJoinParty";
import { useSocial } from "./useSocial";

/** The start page's "Friends' parties" section. Nothing when there are none. */
export function FriendParties() {
	const { live, invites, decline } = useSocial();
	const { join, joining, error } = useJoinParty();
	if (live.length === 0 && invites.length === 0) return null;
	const invited = new Set(invites.map((i) => i.pin));

	const joinButton = (pin: string) => (
		<button type="button" onClick={() => void join(pin)} disabled={joining !== null} className={`${primaryButton} px-4 py-1.5 text-sm`}>
			{joining === pin && <Loader2 size={14} className="animate-spin" />} Join
		</button>
	);

	return (
		<section className="w-full max-w-4xl text-left" aria-label="Friends' parties">
			<h2 className="mb-2 text-2xl">Friends' parties</h2>
			<ul className="flex flex-col gap-2">
				{invites.map((invite) => (
					<li key={`invite-${invite.pin}`} className="flex items-center gap-3 rounded-2xl bg-brand/90 px-4 py-3">
						<Avatar account={invite.from} size={36} />
						<p className="min-w-0 flex-1">
							<span className="font-semibold">{invite.from.displayName}</span> invited you to{" "}
							<span className="font-semibold">{invite.name}</span>
						</p>
						{joinButton(invite.pin)}
						<button
							type="button"
							onClick={() => decline(invite.pin)}
							aria-label={`Decline the invite to ${invite.name}`}
							className="cursor-pointer rounded-full p-1.5 text-white/80 hover:text-white">
							<X size={18} />
						</button>
					</li>
				))}
				{live
					.filter((party) => !invited.has(party.pin))
					.map((party) => (
						<li key={`live-${party.pin}`} className="flex items-center gap-3 rounded-2xl bg-ink-700 px-4 py-3">
							<Avatar account={party.host} size={36} />
							<p className="min-w-0 flex-1">
								<span className="font-semibold">{party.host.displayName}</span> is hosting{" "}
								<span className="font-semibold">{party.name}</span>
								<span className="text-white/50"> · {party.guests} singing</span>
							</p>
							<span className="flex items-center gap-1 rounded-full bg-flame px-2 py-0.5 text-xs font-bold uppercase">
								<Radio size={12} /> Live
							</span>
							{joinButton(party.pin)}
						</li>
					))}
			</ul>
			{error && <p className="mt-2 text-sm text-pink">{error}</p>}
		</section>
	);
}

/** New invites pop up on any page while you're not in a party (the start page lists them itself). */
export function InviteToasts() {
	const { invites, decline } = useSocial();
	const { me } = useLobby();
	const { pathname } = useLocation();
	const { join, joining } = useJoinParty();
	if (me || pathname === "/" || invites.length === 0) return null;

	return (
		<div className="fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
			{invites.map((invite) => (
				<div key={invite.pin} role="status" className="flex animate-pop-in flex-col gap-3 rounded-2xl bg-ink-700 p-4 shadow-2xl shadow-black/50 ring-1 ring-white/10">
					<div className="flex items-center gap-3">
						<Avatar account={invite.from} size={36} />
						<p className="text-sm">
							<span className="font-semibold">{invite.from.displayName}</span> invited you to{" "}
							<span className="font-semibold">{invite.name}</span>
						</p>
					</div>
					<div className="flex justify-end gap-2">
						<button type="button" onClick={() => decline(invite.pin)} className="cursor-pointer rounded-full px-3 py-1.5 text-sm text-white/70 hover:text-white">
							Decline
						</button>
						<button type="button" onClick={() => void join(invite.pin)} disabled={joining !== null} className={`${primaryButton} px-4 py-1.5 text-sm`}>
							{joining === invite.pin && <Loader2 size={14} className="animate-spin" />} Join
						</button>
					</div>
				</div>
			))}
		</div>
	);
}
