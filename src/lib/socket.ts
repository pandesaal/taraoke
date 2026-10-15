import { io, type Socket } from 'socket.io-client'
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/events'
import { SERVER_URL } from './serverUrl'

// Connect explicitly (socket.connect()) once the user creates or joins a room.
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(SERVER_URL, {
  autoConnect: false,
})
