// Shared song queue. Anyone in the lobby can add songs; the server broadcasts
// updates to everyone via 'room:state'.
import type { QueueItem } from '../../../shared/events'

export interface Queue {
  items: QueueItem[]
  add(title: string): void
  next(): void
}

export function useQueue(): Queue {
  throw new Error('useQueue: not implemented')
}
