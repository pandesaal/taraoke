import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Account } from "../../../shared/accounts";
import { AccountContext, accountRequest, type AccountState } from "./useAccount";

const json = (body: unknown): RequestInit => ({
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(body),
});

export function AccountProvider({ children }: { children: ReactNode }) {
	const [account, setAccount] = useState<Account | null | undefined>(undefined);

	useEffect(() => {
		// No database or no server: carry on signed out.
		accountRequest("/me").then(setAccount, () => setAccount(null));
	}, []);

	const signUp = useCallback(async (username: string, password: string, displayName: string) => {
		setAccount(await accountRequest("/signup", { method: "POST", ...json({ username, password, displayName }) }));
	}, []);
	const signIn = useCallback(async (username: string, password: string) => {
		setAccount(await accountRequest("/login", { method: "POST", ...json({ username, password }) }));
	}, []);
	const signOut = useCallback(async () => {
		await accountRequest("/logout", { method: "POST" });
		setAccount(null);
	}, []);
	const update = useCallback(async (changes: Parameters<AccountState["update"]>[0]) => {
		setAccount(await accountRequest("/me", { method: "PATCH", ...json(changes) }));
	}, []);
	const uploadAvatar = useCallback(async (image: Blob) => {
		setAccount(await accountRequest("/me/avatar", { method: "PUT", headers: { "Content-Type": image.type }, body: image }));
	}, []);

	const toggleFavorite = useCallback(
		async (songId: string) => {
			const method = account?.favorites.includes(songId) ? "DELETE" : "PUT";
			setAccount(await accountRequest(`/me/favorites/${encodeURIComponent(songId)}`, { method }));
		},
		[account],
	);

	const setPremium = useCallback(async (on: boolean) => {
		setAccount(await accountRequest("/me/premium", { method: "POST", ...json({ on }) }));
	}, []);

	const value = useMemo<AccountState>(
		() => ({ account, signUp, signIn, signOut, update, uploadAvatar, toggleFavorite, setPremium }),
		[account, signUp, signIn, signOut, update, uploadAvatar, toggleFavorite, setPremium],
	);
	return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
