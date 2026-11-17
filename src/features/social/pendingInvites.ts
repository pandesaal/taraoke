// Friends picked on Create Party, invited once the new party knows its host's account.
import { useEffect } from "react";
import { useLobby } from "../lobby/useLobby";
import { useSocial } from "./useSocial";

let pending: string[] = [];

export function setPendingInvites(userIds: string[]) {
	pending = userIds;
}

/** On the host's party screen: sends the picked invites as soon as it can. */
export function useSendPendingInvites() {
	const { room, me } = useLobby();
	const { invite } = useSocial();
	const pin = room?.pin;
	const hostAccount = me?.role === "host" ? me.account?.id : undefined;

	useEffect(() => {
		if (!pin || !hostAccount || pending.length === 0) return;
		const userIds = pending;
		pending = [];
		invite(pin, userIds).catch((err) => console.error("Couldn't send the invites:", err));
	}, [pin, hostAccount, invite]);
}
