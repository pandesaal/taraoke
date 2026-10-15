import type { ProgressCallback } from "./types";

const CACHE_NAME = "taraoke-models";

/**
 * Downloads a model file, reporting progress, and keeps it in the browser's
 * Cache Storage so later runs don't download it again.
 */
export async function fetchModel(url: string, onProgress?: ProgressCallback): Promise<ArrayBuffer> {
	const cache = await caches.open(CACHE_NAME);
	const cached = await cache.match(url);
	if (cached) {
		onProgress?.(1, "Loaded from cache");
		return cached.arrayBuffer();
	}

	const response = await fetch(url);
	if (!response.ok || !response.body) {
		throw new Error(`Failed to download ${url}: ${response.status}`);
	}
	const total = Number(response.headers.get("content-length")) || 0;
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let received = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		received += value.length;
		const mb = (n: number) => (n / 1e6).toFixed(0);
		onProgress?.(total ? received / total : 0, total ? `${mb(received)} / ${mb(total)} MB` : `${mb(received)} MB`);
	}

	const blob = new Blob(chunks as BlobPart[]);
	await cache.put(url, new Response(blob)).catch(() => {
		// Storage can be full or unavailable (e.g. private browsing); the model still works this run.
	});
	return blob.arrayBuffer();
}
