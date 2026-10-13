// Types shared by the React client (src/) and the lobby server (server/).
// Socket.IO uses these maps to type-check event names and payloads on both ends.

export type Role = 'host' | 'singer'

export interface Player {
  id: string
  name: string
  role: Role
}

export interface QueueItem {
  id: string
  title: string
  addedBy: string
}

export interface Score {
  playerId: string
  songId: string
  points: number
}

export interface RoomState {
  pin: string
  players: Player[]
  queue: QueueItem[]
  // Scores are shown at the end of a song, like at a real karaoke.
  scores: Score[]
}

export type JoinResult = { ok: true; state: RoomState } | { ok: false; error: string }

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void
}

export interface ClientToServerEvents {
  'room:create': (name: string, ack: (result: JoinResult) => void) => void
  'room:join': (pin: string, name: string, ack: (result: JoinResult) => void) => void
  'queue:add': (title: string) => void
  'queue:next': () => void
  'score:submit': (songId: string, points: number) => void
}
