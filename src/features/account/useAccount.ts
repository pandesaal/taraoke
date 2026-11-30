// The signed-in account, provided by <AccountProvider>.
import { createContext, useContext } from "react";
import type { Account } from "../../../shared/accounts";
import type { VoiceRange } from "../../../shared/voice";
import { SERVER_URL } from "../../lib/serverUrl";
import { authFetch, saveSessionToken } from "../../lib/session";

export interface AccountState {
	/** Undefined while checking for a saved sign-in. */
	account: Account | null | undefined;
	signUp(username: string, password: string, displayName: string): Promise<void>;
	signIn(username: string, password: string): Promise<void>;
	signOut(): Promise<void>;
	update(changes: { displayName?: string; private?: boolean; avatar?: string | null; voiceRange?: VoiceRange | null }): Promise<void>;
	uploadAvatar(image: Blob): Promise<void>;
	toggleFavorite(songId: string): Promise<void>;
	/** Demo checkout: turns Premium on or off for this account. */
	setPremium(on: boolean): Promise<void>;
}

export const AccountContext = createContext<AccountState | null>(null);

export function useAccount() {
	const state = useContext(AccountContext);
	if (!state) throw new Error("useAccount must be used inside <AccountProvider>");
	return state;
}

/** Calls the accounts API; throws its error message. */
export async function accountRequest(path: string, init?: RequestInit): Promise<Account | null> {
	const response = await authFetch(`${SERVER_URL}/api/account${path}`, init);
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(body.error ?? `Something went wrong (${response.status}).`);
	// Sign-up and sign-in hand back a token; signed out (or expired) drops it.
	if (body.token) saveSessionToken(body.token);
	else if (body.account === null) saveSessionToken(null);
	return body.account ?? null;
}

export const avatarUrl = (account: Pick<Account, "id" | "avatarVersion">) =>
	`${SERVER_URL}/api/account/users/${account.id}/avatar?v=${account.avatarVersion}`;
