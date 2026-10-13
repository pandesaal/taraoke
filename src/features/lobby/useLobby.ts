// Creates or joins a room through the lobby server (src/lib/socket.ts) and keeps
// the latest RoomState. Each device picks its role here: host or singer.
import type { RoomState } from '../../../shared/events'

export interface Lobby {
  room: RoomState | null
  createRoom(name: string): Promise<void>
  joinRoom(pin: string, name: string): Promise<void>
}

export function useLobby(): Lobby {
  throw new Error('useLobby: not implemented')
}
