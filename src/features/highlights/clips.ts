// Records video highlights (camera + mic).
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
