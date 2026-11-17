// The device's party connection: create or join, the live RoomState, and reconnecting.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { JoinResult, PartyMode, RoomState, Session } from "../../../shared/events";
import { partySummary, type PartySummary } from "../../../shared/standings";
import { saveSession, savedSession } from "../../lib/device";
import { startClockSync } from "../../lib/serverClock";
import { socket } from "../../lib/socket";
import { JoinError, LobbyContext, type Lobby, type LobbyStatus } from "./useLobby";
import { accountRequest, useAccount } from "../account/useAccount";

function request(send: (ack: (result: JoinResult) => void) => void) {
	return new Promise<JoinResult>((resolve) => {
		if (!socket.connected) socket.connect();
		send(resolve);
	});
}

export function LobbyProvider({ children }: { children: ReactNode }) {
	const [session, setSession] = useState<Session | null>(savedSession);
	const [room, setRoom] = useState<RoomState | null>(null);
	const [status, setStatus] = useState<LobbyStatus>(() => (savedSession() ? "resuming" : "none"));
	const [closedReason, setClosedReason] = useState<string | null>(null);
	const [closedSummary, setClosedSummary] = useState<PartySummary | null>(null);

	const remember = useCallback((next: Session | null) => {
		saveSession(next);
		setSession(next);
	}, []);

	const settle = useCallback(
		(result: JoinResult) => {
			if (!result.ok) throw new JoinError(result.error, result.code);
			remember(result.session);
			setRoom(result.state);
			setClosedReason(null);
			setClosedSummary(null);
			setStatus("connected");
		},
		[remember],
	);

	useEffect(() => startClockSync(socket), []);

	useEffect(() => {
		const onState = (state: RoomState) => setRoom(state);
		const onClosed = (reason: string, summary?: PartySummary) => {
			remember(null);
			setRoom(null);
			setClosedReason(reason);
			setClosedSummary(summary ?? null);
			setStatus("none");
			socket.disconnect();
		};
		const onDisconnect = () => setStatus((current) => (current === "connected" ? "reconnecting" : current));
		socket.on("room:state", onState);
		socket.on("room:closed", onClosed);
		socket.on("disconnect", onDisconnect);
		return () => {
			socket.off("room:state", onState);
			socket.off("room:closed", onClosed);
			socket.off("disconnect", onDisconnect);
		};
	}, [remember]);

	// Rejoin the saved party on load and after every reconnect.
	useEffect(() => {
		if (!session) return;
		const resume = () =>
			socket.emit("room:resume", session, (result) => {
				if (result.ok) {
					setRoom(result.state);
					setStatus("connected");
				} else {
					remember(null);
					setRoom(null);
					setStatus("none");
					socket.disconnect();
				}
			});
		socket.on("connect", resume);
		if (socket.connected) resume();
		else socket.connect();
		return () => {
			socket.off("connect", resume);
		};
	}, [session, remember]);

	const createRoom = useCallback(
		async (name: string, mode: PartyMode, online = false) =>
			settle(await request((ack) => socket.emit("room:create", { name, mode, online }, ack))),
		[settle],
	);

	const joinRoom = useCallback(
		async (pin: string, name: string) =>
			settle(await request((ack) => socket.emit("room:join", { pin, name }, ack))),
		[settle],
	);

	const leave = useCallback(() => {
		const host = room?.players.find((p) => p.id === session?.playerId)?.role === "host";
		socket.emit(host ? "room:end" : "room:leave");
		// The host disconnects before the server's summary could arrive.
		setClosedSummary(host && room ? partySummary(room) : null);
		remember(null);
		setRoom(null);
		setStatus("none");
		socket.disconnect();
	}, [room, session, remember]);

	// A signed-in device's player takes its account's name and picture, and its scores are saved.
	const { account } = useAccount();
	const linked =
		account && session && `${account.id}:${account.displayName}:${account.avatar}:${account.avatarVersion}:${account.premium}`;
	useEffect(() => {
		if (!linked || !session || status !== "connected") return;
		accountRequest("/link", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(session),
		}).catch(() => {});
	}, [linked, session, status]);

	const me = room?.players.find((p) => p.id === session?.playerId) ?? null;

	const value = useMemo<Lobby>(
		() => ({ status, room, me, session, closedReason, closedSummary, socket, createRoom, joinRoom, leave }),
		[status, room, me, session, closedReason, closedSummary, createRoom, joinRoom, leave],
	);

	return <LobbyContext.Provider value={value}>{children}</LobbyContext.Provider>;
}
