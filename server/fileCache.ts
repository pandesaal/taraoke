// Hosted storage is slow to stream from, so media files are cached on disk and served from there.
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { getObject, type StoredObject } from "./storage.ts";

const CACHE_DIR = process.env.SONG_CACHE_DIR ?? path.join(tmpdir(), "taraoke-song-cache");
const copying = new Map<string, Promise<void>>();

export const cachePath = (file: StoredObject) => path.join(CACHE_DIR, file.key.replaceAll("/", "_"));

export async function isCached(file: StoredObject) {
	try {
		return (await stat(cachePath(file))).size === file.size;
	} catch {
		return false;
	}
}

/** Copies the file to disk in the background, unless that's already happening. */
export function cacheInBackground(file: StoredObject) {
	if (copying.has(file.key)) return;
	const target = cachePath(file);
	const partial = `${target}.partial`;
	const copy = (async () => {
		await mkdir(CACHE_DIR, { recursive: true });
		await pipeline(await getObject(file.key), createWriteStream(partial));
		await rename(partial, target);
	})()
		.catch(async (err) => {
			console.error(`[cache] Couldn't cache ${file.key}:`, err);
			await rm(partial, { force: true });
		})
		.finally(() => copying.delete(file.key));
	copying.set(file.key, copy);
}

/** Resolves once the file's background copy (if any) is done. */
export const cached = (file: StoredObject) => copying.get(file.key) ?? Promise.resolve();

/** Parses a "bytes=start-end" Range header against a file's length. */
export function parseRange(header: string, length: number) {
	const match = /^bytes=(\d*)-(\d*)$/.exec(header);
	if (!match || (!match[1] && !match[2])) return null;
	let start: number;
	let end: number;
	if (match[1]) {
		start = Number(match[1]);
		end = match[2] ? Math.min(Number(match[2]), length - 1) : length - 1;
	} else {
		start = Math.max(0, length - Number(match[2]));
		end = length - 1;
	}
	return start <= end && start < length ? { start, end } : null;
}

/**
 * Sends a stored file, from disk when cached, else straight from the bucket (and caches it).
 * Supports Range requests, so videos can be seeked without downloading them whole.
 */
export async function sendStored(req: Request, res: Response, file: StoredObject, cacheControl: string) {
	// The app is cross-origin isolated, so media must opt in to being embedded.
	res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
	res.setHeader("Content-Type", file.contentType);
	res.setHeader("Accept-Ranges", "bytes");
	res.setHeader("Cache-Control", cacheControl);

	if (await isCached(file)) {
		// sendFile handles Range requests itself, and keeps the headers set above.
		await new Promise<void>((resolve, reject) =>
			res.sendFile(cachePath(file), (err) => (err && !res.headersSent ? reject(err) : resolve())),
		);
		return;
	}
	cacheInBackground(file);

	const range = req.headers.range && parseRange(req.headers.range, file.size);
	if (req.headers.range && !range) {
		res.status(416).setHeader("Content-Range", `bytes */${file.size}`).end();
		return;
	}
	if (range) {
		res.status(206);
		res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${file.size}`);
		res.setHeader("Content-Length", range.end - range.start + 1);
	} else {
		res.setHeader("Content-Length", file.size);
	}
	await pipeline(await getObject(file.key, range || undefined), res);
}
