import type { FriendGroup, FriendsList, PublicProfile, PublicUser, Relation } from "../../../shared/accounts";
import { SERVER_URL } from "../../lib/serverUrl";
import { authFetch } from "../../lib/session";

export type FoundUser = PublicUser & { relation: Relation };

/** A failed request; `code` is "premium" when the feature needs Premium. */
export class ApiError extends Error {
	readonly code?: string;
	constructor(message: string, code?: string) {
		super(message);
		this.code = code;
	}
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await authFetch(`${SERVER_URL}/api/account${path}`, init);
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw new ApiError(body.error ?? `Something went wrong (${response.status}).`, body.code);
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

const groupsCall = (path: string, method: string, body?: unknown) =>
	call<{ groups: FriendGroup[] }>(path, {
		method,
		...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
	}).then((r) => r.groups);

export const getGroups = () => groupsCall("/groups", "GET");
export const createGroup = (name: string, memberIds: string[]) => groupsCall("/groups", "POST", { name, memberIds });
export const updateGroup = (id: string, name: string, memberIds: string[]) =>
	groupsCall(`/groups/${encodeURIComponent(id)}`, "PUT", { name, memberIds });
export const deleteGroup = (id: string) => groupsCall(`/groups/${encodeURIComponent(id)}`, "DELETE");

/** Adds `id` to the set, or takes it out. */
export const toggled = (set: ReadonlySet<string>, id: string) => {
	const next = new Set(set);
	if (next.has(id)) next.delete(id);
	else next.add(id);
	return next;
};
