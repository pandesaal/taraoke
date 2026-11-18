// "/social": signed-in devices hear about their friends' live parties and party invites.
import type { Server } from "socket.io";
import type { PublicUser } from "../shared/accounts.ts";
import type { SocialClientEvents, SocialServerEvents, SocialState } from "../shared/social.ts";
import { sessionUserId, tokenUserId, UserModel } from "./accounts.ts";
import { friendIds } from "./friends.ts";
import { onLobbyEvent, partiesHostedBy, partyInfo } from "./lobby.ts";

/** PIN → invited account id → who invited them. Only while the party runs. */
const invites = new Map<string, Map<string, string>>();

async function publicUsers(ids: string[]): Promise<Map<string, PublicUser>> {
	const users = await UserModel.find({ id: { $in: [...new Set(ids)] } });
	return new Map(
		users.map((u) => [
			u.id,
			{ id: u.id, username: u.username, displayName: u.displayName, avatar: u.avatar ?? null, avatarVersion: u.avatarVersion ?? 0 },
		]),
	);
}

async function stateFor(userId: string): Promise<SocialState> {
	const parties = partiesHostedBy(new Set(await friendIds(userId)));
	const mine = [...invites].flatMap(([pin, invited]) => {
		const from = invited.get(userId);
		const party = partyInfo(pin);
		return from && party ? [{ pin, name: party.name, from }] : [];
	});
	const users = await publicUsers([...parties.map((p) => p.hostAccountId), ...mine.map((i) => i.from)]);
	return {
		live: parties.flatMap((p) => {
			const host = users.get(p.hostAccountId);
			return host ? [{ pin: p.pin, name: p.name, host, guests: p.guests }] : [];
		}),
		invites: mine.flatMap((i) => {
			const from = users.get(i.from);
			return from ? [{ pin: i.pin, name: i.name, from }] : [];
		}),
	};
}

export function attachSocial(io: Server) {
	const social = io.of("/social") as unknown as Server<SocialClientEvents, SocialServerEvents>;
	const push = async (userIds: Iterable<string>) => {
		for (const id of new Set(userIds)) social.to(`user:${id}`).emit("social:state", await stateFor(id));
	};

	onLobbyEvent((event) => {
		void (async () => {
			if (event.type === "joined") {
				// Joining answers the invite.
				if (invites.get(event.pin)?.delete(event.accountId)) await push([event.accountId]);
				return;
			}
			const invited = [...(invites.get(event.pin)?.keys() ?? [])];
			if (event.type === "closed") invites.delete(event.pin);
			const friends = event.hostAccountId ? await friendIds(event.hostAccountId) : [];
			await push([...friends, ...invited]);
		})().catch((err) => console.error("[social] Couldn't update friends:", err));
	});

	social.on("connection", (socket) => {
		// Identified by the sign-in token or cookie; signed-out devices have nothing to hear here.
		const userId = tokenUserId(socket.handshake.auth?.token) ?? sessionUserId(socket.handshake.headers.cookie);
		if (!userId) {
			socket.disconnect(true);
			return;
		}
		void socket.join(`user:${userId}`);
		const send = async () => socket.emit("social:state", await stateFor(userId));
		socket.on("social:refresh", () => void send().catch(() => {}));

		socket.on("social:invite", async (options, ack) => {
			const pin = String(options?.pin ?? "");
			if (partyInfo(pin)?.hostAccountId !== userId) return ack({ ok: false, error: "Only the host can invite people." });
			const friends = new Set(await friendIds(userId));
			const chosen = (Array.isArray(options.userIds) ? options.userIds : []).map(String).filter((id) => friends.has(id));
			const invited = invites.get(pin) ?? new Map<string, string>();
			for (const id of chosen) invited.set(id, userId);
			invites.set(pin, invited);
			await push(chosen);
			ack({ ok: true });
		});

		socket.on("social:decline", (pin) => {
			if (invites.get(String(pin))?.delete(userId)) void push([userId]);
		});

		// After the handlers above, so nothing sent right after connecting is missed.
		void send().catch(() => {});
	});
}
