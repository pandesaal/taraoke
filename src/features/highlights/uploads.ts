// Clips this host is still uploading (they're never kept on the host itself).
import { useSyncExternalStore } from "react";

let pending: Record<string, number> = {};
const listeners = new Set<() => void>();

export async function trackUpload(queueItemId: string, upload: Promise<void>) {
	pending = { ...pending, [queueItemId]: (pending[queueItemId] ?? 0) + 1 };
	listeners.forEach((l) => l());
	try {
		await upload;
	} catch (err) {
		console.error("Couldn't upload a highlight:", err);
	} finally {
		pending = { ...pending, [queueItemId]: pending[queueItemId] - 1 };
		listeners.forEach((l) => l());
	}
}

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

/** How many of this song's clips are still uploading. */
export function usePendingUploads(queueItemId: string) {
	return useSyncExternalStore(subscribe, () => pending[queueItemId] ?? 0);
}
