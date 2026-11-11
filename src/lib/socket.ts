import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "../../shared/events";
import { SERVER_URL } from "./serverUrl";

export type LobbySocket = Socket<ServerToClientEvents, ClientToServerEvents>;

// Connected explicitly (socket.connect()) once the device creates or joins a party.
const options = { autoConnect: false };
export const socket: LobbySocket = SERVER_URL ? io(SERVER_URL, options) : io(options);
