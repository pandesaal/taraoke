// Records video highlights (camera + mic) and saves them locally in IndexedDB
// with idb-keyval, for playback after the session.
export interface Clip {
  id: string
  createdAt: number
  video: Blob
}

export async function saveClip(_video: Blob): Promise<Clip> {
  throw new Error('saveClip: not implemented')
}

export async function listClips(): Promise<Clip[]> {
  throw new Error('listClips: not implemented')
}
