import type { FriendsList, PublicProfile, PublicUser, Relation } from "../../../shared/accounts";
import { SERVER_URL } from "../../lib/serverUrl";

export type FoundUser = PublicUser & { relation: Relation };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${SERVER_URL}/api/account${path}`, { credentials: "include", ...init });
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(body.error ?? `Something went wrong (${response.status}).`);
	return body as T;
}

const post = (path: string, body: unknown) =>
	call<{ relation: Relation }>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const getFriends = () => call<FriendsList>("/friends");
export const searchUsers = (query: string) =>
	call<{ users: FoundUser[] }>(`/users/search?q=${encodeURIComponent(query)}`).then((r) => r.users);
export const userByCode = (code: string) =>
	call<{ user: FoundUser }>(`/users/by-code/${encodeURIComponent(code.trim().toUpperCase())}`).then((r) => r.user);
export const getProfile = (username: string) => call<PublicProfile>(`/users/${encodeURIComponent(username)}/profile`);

export const sendRequest = (userId: string) => post("/friends/request", { userId }).then((r) => r.relation);
export const acceptRequest = (userId: string) => post("/friends/accept", { userId }).then((r) => r.relation);
/** Declines, cancels or unfriends. */
export const removeFriend = (userId: string) =>
	call<{ relation: Relation }>(`/friends/${encodeURIComponent(userId)}`, { method: "DELETE" }).then((r) => r.relation);

/** Where a friend code's QR points. */
export const friendCodeUrl = (code: string) => `${location.origin}/add/${code}`;
