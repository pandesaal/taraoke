// The device's party connection, provided by <LobbyProvider> (LobbyProvider.tsx).
import { createContext, useContext, useEffect } from "react";
import type { JoinErrorCode, PartyMode, Player, RoomState, Session, SingerUpdate } from "../../../shared/events";
import type { PartySummary } from "../../../shared/standings";
import { socket, type LobbySocket } from "../../lib/socket";

export type LobbyStatus =
	/** Checking whether a saved session can be resumed. */
	| "resuming"
	/** Not in a party. */
	| "none"
	| "connected"
	/** In a party, but the connection dropped; Socket.IO is retrying. */
	| "reconnecting";

export interface Lobby {
	status: LobbyStatus;
	room: RoomState | null;
	me: Player | null;
	/** This device's party session, e.g. to prove membership to the highlights API. */
	session: Session | null;
	/** Why the last party ended for this device, to tell the user. */
	closedReason: string | null;
	/** Final standings of the party that just ended, if it had any songs. */
	closedSummary: PartySummary | null;
	socket: LobbySocket;
	createRoom(name: string, mode: PartyMode, online?: boolean): Promise<void>;
	joinRoom(pin: string, name: string): Promise<void>;
	/** Leaves the party (a guest) or ends it for everyone (the host). */
	leave(): void;
}

export const LobbyContext = createContext<Lobby | null>(null);

/** Creating or joining failed; `code` says why (e.g. "full", to offer Premium). */
export class JoinError extends Error {
	readonly code?: JoinErrorCode;
	constructor(message: string, code?: JoinErrorCode) {
		super(message);
		this.code = code;
	}
}

export function useLobby(): Lobby {
	const lobby = useContext(LobbyContext);
	if (!lobby) throw new Error("useLobby must be used inside <LobbyProvider>");
	return lobby;
}

/** Calls `listener` with every singer's live updates. */
export function useSingerUpdates(listener: (update: SingerUpdate) => void) {
	useEffect(() => {
		socket.on("singer:update", listener);
		return () => {
			socket.off("singer:update", listener);
		};
	}, [listener]);
}
