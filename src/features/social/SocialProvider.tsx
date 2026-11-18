import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import type { SocialClientEvents, SocialServerEvents, SocialState } from "../../../shared/social";
import { SERVER_URL } from "../../lib/serverUrl";
import { sessionToken } from "../../lib/session";
import { useAccount } from "../account/useAccount";
import { SocialContext, type Social } from "./useSocial";

type SocialSocket = Socket<SocialServerEvents, SocialClientEvents>;

const EMPTY: SocialState = { live: [], invites: [] };

export function SocialProvider({ children }: { children: ReactNode }) {
	const { account } = useAccount();
	const socket = useRef<SocialSocket | null>(null);
	const [state, setState] = useState<{ accountId: string; data: SocialState } | null>(null);
	const accountId = account?.id;

	// A fresh connection per account: the server reads who you are from the sign-in token when it connects.
	useEffect(() => {
		if (!accountId) return;
		const next: SocialSocket = io(`${SERVER_URL}/social`, {
			forceNew: true,
			withCredentials: true,
			auth: { token: sessionToken() },
		});
		next.on("social:state", (data) => setState({ accountId, data }));
		socket.current = next;
		return () => {
			next.disconnect();
			socket.current = null;
		};
	}, [accountId]);

	const invite = useCallback(
		(pin: string, userIds: string[]) =>
			new Promise<void>((resolve, reject) => {
				if (!socket.current) return reject(new Error("Sign in to invite friends."));
				socket.current.emit("social:invite", { pin, userIds }, (result) =>
					result.ok ? resolve() : reject(new Error(result.error)),
				);
			}),
		[],
	);
	const decline = useCallback((pin: string) => void socket.current?.emit("social:decline", pin), []);

	const data = state && state.accountId === accountId ? state.data : EMPTY;
	const value = useMemo<Social>(() => ({ ...data, invite, decline }), [data, invite, decline]);
	return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}
