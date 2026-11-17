// Highlight clips recorded on this host during the party (uploaded in stage 15).
import { useSyncExternalStore } from "react";
import type { Moment } from "./moments";

export interface Clip {
	id: string;
	queueItemId: string;
	songTitle: string;
	/** Song time the clip covers. */
	startMs: number;
	endMs: number;
	kind: Moment["kind"];
	blob: Blob;
}

let clips: Clip[] = [];
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

export function addClip(clip: Clip) {
	clips = [...clips, clip];
	changed();
}

/** Drops a song's clips, e.g. when it's restarted and recorded again. */
export function clearClips(queueItemId: string) {
	if (!clips.some((c) => c.queueItemId === queueItemId)) return;
	clips = clips.filter((c) => c.queueItemId !== queueItemId);
	changed();
}

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

/** Every clip so far, oldest first. */
export function useClips(): Clip[] {
	return useSyncExternalStore(subscribe, () => clips);
}
