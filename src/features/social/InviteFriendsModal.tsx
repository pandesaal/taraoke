// The host picks friends to invite to the party (like the "Add friends to party" mockup).
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Loader2, Send } from "lucide-react";
import type { PublicUser } from "../../../shared/accounts";
import { primaryButton } from "../../components/styles";
import { useAccount } from "../account/useAccount";
import { getFriends, toggled } from "../friends/friendsApi";
import { FriendChecklist } from "../friends/FriendChecklist";
import { Modal } from "../lobby/ui";
import { useSocial } from "./useSocial";

export function InviteFriendsModal({ pin, onClose }: { pin: string; onClose: () => void }) {
	const { account } = useAccount();
	const { invite } = useSocial();
	const [friends, setFriends] = useState<PublicUser[] | null>(null);
	const [chosen, setChosen] = useState<Set<string>>(new Set());
	const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		getFriends().then((list) => setFriends(list.friends), () => setFriends([]));
	}, []);

	const toggle = (id: string) => setChosen((current) => toggled(current, id));

	const send = async () => {
		setState("sending");
		setError(null);
		try {
			await invite(pin, [...chosen]);
			setState("sent");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			setState("idle");
		}
	};

	return (
		<Modal title="Invite friends" onClose={onClose}>
			{!account ? (
				<p className="text-white/70">
					<Link to="../account" relative="path" onClick={onClose} className="font-semibold text-orange hover:underline">
						Sign in
					</Link>{" "}
					to invite your friends. Anyone can still join with the QR code.
				</p>
			) : friends === null ? (
				<Loader2 size={24} className="animate-spin text-white/50" />
			) : friends.length === 0 ? (
				<p className="text-white/70">No friends yet. Add some from your profile, then invite them here.</p>
			) : state === "sent" ? (
				<div className="flex flex-col items-center gap-3 text-center">
					<p>Invites sent! They'll see them while Tara-oke is open.</p>
					<button type="button" onClick={onClose} className={primaryButton}>
						Done
					</button>
				</div>
			) : (
				<div className="flex flex-col gap-4">
					<FriendChecklist friends={friends} chosen={chosen} onToggle={toggle} />
					{error && <p className="text-sm text-pink">{error}</p>}
					<button type="button" onClick={() => void send()} disabled={chosen.size === 0 || state === "sending"} className={primaryButton}>
						{state === "sending" ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
						Invite {chosen.size || ""}
					</button>
				</div>
			)}
		</Modal>
	);
}
