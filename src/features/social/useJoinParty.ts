import { useState } from "react";
import { useNavigate } from "react-router";
import { useAccount } from "../account/useAccount";
import { useLobby } from "../lobby/useLobby";

/** Joins a friend's party straight from the app: no PIN to type, and your account's name. */
export function useJoinParty() {
	const { account } = useAccount();
	const { joinRoom } = useLobby();
	const navigate = useNavigate();
	const [joining, setJoining] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const join = async (pin: string) => {
		setJoining(pin);
		setError(null);
		try {
			await joinRoom(pin, account?.displayName ?? "");
			navigate("/party");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setJoining(null);
		}
	};
	return { join, joining, error };
}
