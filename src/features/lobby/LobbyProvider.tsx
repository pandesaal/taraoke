// The device's connection to its party: creates or joins a room through the
// lobby server (server/lobby.ts), keeps the latest RoomState, and reconnects
// with the saved session after a refresh or a dropped connection.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { JoinResult, PartyMode, RoomState, Session } from "../../../shared/events";
import { saveSession, savedSession } from "../../lib/device";
import { startClockSync } from "../../lib/serverClock";
import { socket } from "../../lib/socket";
import { JoinError, LobbyContext, type Lobby, type LobbyStatus } from "./useLobby";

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
			setStatus("connected");
		},
		[remember],
	);

	useEffect(() => startClockSync(socket), []);

	useEffect(() => {
		const onState = (state: RoomState) => setRoom(state);
		const onClosed = (reason: string) => {
			remember(null);
			setRoom(null);
			setClosedReason(reason);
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
		async (name: string, mode: PartyMode) =>
			settle(await request((ack) => socket.emit("room:create", { name, mode }, ack))),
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
		remember(null);
		setRoom(null);
		setStatus("none");
		socket.disconnect();
	}, [room, session, remember]);

	const me = room?.players.find((p) => p.id === session?.playerId) ?? null;

	const value = useMemo<Lobby>(
		() => ({ status, room, me, closedReason, socket, createRoom, joinRoom, leave }),
		[status, room, me, closedReason, createRoom, joinRoom, leave],
	);

	return <LobbyContext.Provider value={value}>{children}</LobbyContext.Provider>;
}
