// The songbook: details in MongoDB, files in the bucket.
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import express, { type Request, type Response } from "express";
import mongoose from "mongoose";
import {
	COVER_MAX_BYTES,
	COVER_TYPES,
	SONG_FILE_KINDS,
	type SongFileKind,
	type SongRecord,
	type SongUpdate,
	type StoredFileKind,
} from "../shared/songs.ts";
import { findCover } from "./covers.ts";
import { SongModel } from "./songModel.ts";
import { localOnly } from "./localOnly.ts";
import {
	deleteObject,
	deletePrefix,
	getObject,
	putObject,
	requireStorage,
	storageReady,
	type StoredObject,
} from "./storage.ts";

const MONGODB_URI = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017";
const MONGODB_DB = process.env.MONGODB_DB ?? "taraoke";

const connected = () => mongoose.connection.readyState === mongoose.ConnectionStates.connected;

export async function connectSongs() {
	await mongoose.connect(MONGODB_URI, { dbName: MONGODB_DB, serverSelectionTimeoutMS: 10_000 });
	await SongModel.init();
	console.log(`[songs] Connected to MongoDB database "${MONGODB_DB}"`);
	if (!storageReady()) return;
	void cacheAllFiles();
	// Songs saved before covers were added, or whose lookup failed (e.g. offline).
	for (const song of await SongModel.find({ cover: { $exists: false } }, { id: 1 })) queueCoverLookup(song.id);
}

const STORED_FILE_KINDS: readonly StoredFileKind[] = [...SONG_FILE_KINDS, "cover"];
// iTunes allows roughly 20 searches a minute, so lookups run one at a time, spaced out.
const COVER_LOOKUP_GAP_MS = 3500;
let coverLookups = Promise.resolve();

/** Finds the song's album cover in the background and saves it as its "cover" file. */
function queueCoverLookup(songId: string) {
	coverLookups = coverLookups
		.then(() => lookUpCover(songId))
		.catch((err) => console.error(`[covers] Lookup failed for ${songId}, will retry on restart:`, err))
		.then(() => new Promise((resolve) => setTimeout(resolve, COVER_LOOKUP_GAP_MS)));
}

// An uploaded cover is never replaced by a lookup.
const coverUploaded = async (songId: string) => (await SongModel.exists({ id: songId, cover: "uploaded" })) !== null;

async function lookUpCover(songId: string) {
	const song = await SongModel.findOne({ id: songId }, { title: 1, artist: 1, cover: 1 });
	if (!song || song.cover === "uploaded") return;
	const found = await findCover(song.title, song.artist);
	if (await coverUploaded(songId)) return;
	if (found) await saveFile(songId, "cover", Buffer.from(found.image), found.contentType);
	else await deleteFile(songId, "cover");
	// The title or artist may have changed meanwhile; that change queued its own lookup.
	await SongModel.updateOne({ id: songId }, { $set: { cover: found ? "itunes" : "none" } });
	console.log(`[covers] ${song.artist} - ${song.title}: ${found ? `found (${found.album})` : "no match"}`);
}

/** Caches every song's files on disk ahead of time. */
async function cacheAllFiles() {
	let copied = 0;
	for await (const song of SongModel.find({}, { storage: 1 })) {
		for (const file of Object.values(song.storage ?? {})) {
			if (!file?.key || (await isCached(file))) continue;
			cacheInBackground(file);
			await copying.get(file.key);
			copied++;
		}
	}
	if (copied > 0) console.log(`[songs] Cached ${copied} song files on disk`);
}

/** Saves a file under a new key, then deletes the one it replaces. */
async function saveFile(songId: string, kind: StoredFileKind, body: Buffer | NodeJS.ReadableStream, contentType: string) {
	const key = `songs/${songId}/${kind}-${randomUUID()}`;
	const size = await putObject(key, body, contentType);
	const file: StoredObject = { key, size, contentType };
	const before = await SongModel.findOneAndUpdate({ id: songId }, { $set: { [`storage.${kind}`]: file } }, { projection: { storage: 1 } });
	fileLookups.set(`${songId}/${kind}`, file);
	// The song was deleted meanwhile.
	if (!before) await deleteObject(key);
	const old = before?.storage?.[kind];
	if (old) await forget(old);
}

async function forget(file: StoredObject) {
	await deleteObject(file.key);
	await rm(cachePath(file), { force: true });
}

// Hosted storage is slow to stream from, so song files are cached on disk.
const CACHE_DIR = process.env.SONG_CACHE_DIR ?? path.join(tmpdir(), "taraoke-song-cache");
const fileLookups = new Map<string, StoredObject>();
const copying = new Map<string, Promise<void>>();

const cachePath = (file: StoredObject) => path.join(CACHE_DIR, file.key.replaceAll("/", "_"));

async function isCached(file: StoredObject) {
	try {
		return (await stat(cachePath(file))).size === file.size;
	} catch {
		return false;
	}
}

/** Copies the file to disk in the background, unless that's already happening. */
function cacheInBackground(file: StoredObject) {
	if (copying.has(file.key)) return;
	const target = cachePath(file);
	const partial = `${target}.partial`;
	const copy = (async () => {
		await mkdir(CACHE_DIR, { recursive: true });
		await pipeline(await getObject(file.key), createWriteStream(partial));
		await rename(partial, target);
	})()
		.catch(async (err) => {
			console.error(`[songs] Couldn't cache ${file.key}:`, err);
			await rm(partial, { force: true });
		})
		.finally(() => copying.delete(file.key));
	copying.set(file.key, copy);
}

async function findFile(songId: string, kind: StoredFileKind) {
	const lookup = `${songId}/${kind}`;
	const known = fileLookups.get(lookup);
	if (known) return known;
	const file = (await SongModel.findOne({ id: songId }, { storage: 1 }))?.storage?.[kind];
	if (file) fileLookups.set(lookup, file);
	return file;
}

async function deleteFile(songId: string, kind: StoredFileKind) {
	fileLookups.delete(`${songId}/${kind}`);
	const before = await SongModel.findOneAndUpdate({ id: songId }, { $unset: { [`storage.${kind}`]: 1 } }, { projection: { storage: 1 } });
	const old = before?.storage?.[kind];
	if (old) await forget(old);
}

/** Deletes all of a song's files, including any left behind by failed deletes. */
async function deleteAllFiles(songId: string, files: StoredObject[]) {
	for (const kind of STORED_FILE_KINDS) fileLookups.delete(`${songId}/${kind}`);
	for (const file of files) await rm(cachePath(file), { force: true });
	await deletePrefix(`songs/${songId}/`);
}

const isKind = (kind: string): kind is SongFileKind => (SONG_FILE_KINDS as readonly string[]).includes(kind);
const isStoredKind = (kind: string): kind is StoredFileKind => (STORED_FILE_KINDS as readonly string[]).includes(kind);

function fail(res: Response, err: unknown) {
	console.error("[songs]", err);
	const message = err instanceof Error ? err.message : String(err);
	const invalid = err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError;
	const duplicate = err instanceof mongoose.mongo.MongoServerError && err.code === 11000;
	const status = invalid ? 400 : duplicate ? 409 : connected() ? 500 : 503;
	res.status(status).json({ error: message });
}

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

export const songsRouter = express.Router();

songsRouter.get("/", async (_req, res) => {
	try {
		// Songs still uploading (or whose upload failed) aren't listed.
		const all = await SongModel.find(Object.fromEntries(SONG_FILE_KINDS.map((kind) => [`storage.${kind}`, { $exists: true }]))).sort({ createdAt: -1 });
		res.json(all);
	} catch (err) {
		fail(res, err);
	}
});

songsRouter.get("/:id", async (req, res) => {
	try {
		const song = await SongModel.findOne({ id: req.params.id });
		if (song) res.json(song);
		else res.status(404).json({ error: "Song not found" });
	} catch (err) {
		fail(res, err);
	}
});

// Creates the song's details. Its files are uploaded next, one PUT each.
songsRouter.post("/", localOnly, express.json({ limit: "20mb" }), async (req, res) => {
	try {
		// The schema drops unknown fields and checks the rest.
		const song = await SongModel.create({ ...(req.body as Partial<SongRecord>), cover: undefined, storage: undefined });
		res.status(201).json(song);
		queueCoverLookup(song.id);
	} catch (err) {
		fail(res, err);
	}
});

songsRouter.patch("/:id", localOnly, express.json({ limit: "20mb" }), async (req, res) => {
	const body = req.body as SongUpdate;
	const update: SongUpdate = {};
	for (const key of ["title", "artist", "lrc", "lyricsSource", "language", "notes", "notesVersion"] as const) {
		if (body?.[key] !== undefined) Object.assign(update, { [key]: body[key] });
	}
	try {
		const before = await SongModel.findOne({ id: req.params.id }, { title: 1, artist: 1 });
		const song = await SongModel.findOneAndUpdate({ id: req.params.id }, { $set: update }, { new: true, runValidators: true });
		if (song) res.json(song);
		else res.status(404).json({ error: "Song not found" });
		// A corrected title or artist may match a different album.
		if (song && before && (before.title !== song.title || before.artist !== song.artist)) queueCoverLookup(song.id);
	} catch (err) {
		fail(res, err);
	}
});

songsRouter.delete("/:id", localOnly, requireStorage, async (req: Request<{ id: string }>, res) => {
	try {
		const song = await SongModel.findOneAndDelete({ id: req.params.id }, { projection: { storage: 1 } });
		await deleteAllFiles(req.params.id, Object.values(song?.storage ?? {}).filter((f) => f?.key) as StoredObject[]);
		res.status(204).end();
	} catch (err) {
		fail(res, err);
	}
});

// Body: the file itself, streamed straight into the bucket.
songsRouter.put("/:id/files/:kind", localOnly, requireStorage, async (req: Request<{ id: string; kind: string }>, res) => {
	const { id, kind } = req.params;
	if (!isKind(kind)) {
		res.status(400).json({ error: `Unknown file kind "${kind}"` });
		return;
	}
	try {
		if (!(await SongModel.exists({ id }))) {
			res.status(404).json({ error: "Song not found" });
			return;
		}
		await saveFile(id, kind, req, req.headers["content-type"] ?? "application/octet-stream");
		res.status(204).end();
	} catch (err) {
		fail(res, err);
	}
});

// Body: the image itself.
songsRouter.put(
	"/:id/cover",
	localOnly,
	requireStorage,
	express.raw({ type: COVER_TYPES, limit: COVER_MAX_BYTES }),
	async (req: Request<{ id: string }>, res) => {
		const { id } = req.params;
		const contentType = req.headers["content-type"] ?? "";
		if (!COVER_TYPES.includes(contentType) || !Buffer.isBuffer(req.body) || req.body.length === 0) {
			res.status(400).json({ error: "Upload a JPEG, PNG or WebP image." });
			return;
		}
		try {
			if (!(await SongModel.exists({ id }))) {
				res.status(404).json({ error: "Song not found" });
				return;
			}
			await saveFile(id, "cover", req.body, contentType);
			res.json(await SongModel.findOneAndUpdate({ id }, { $set: { cover: "uploaded" } }, { new: true }));
		} catch (err) {
			fail(res, err);
		}
	},
);

// Supports Range requests, so videos can be seeked without downloading them whole.
songsRouter.get("/:id/files/:kind", requireStorage, async (req: Request<{ id: string; kind: string }>, res) => {
	const { id, kind } = req.params;
	if (!isStoredKind(kind)) {
		res.status(400).json({ error: `Unknown file kind "${kind}"` });
		return;
	}
	try {
		const file = await findFile(id, kind);
		if (!file) {
			res.status(404).json({ error: "File not found" });
			return;
		}
		// The app is cross-origin isolated, so media must opt in to being embedded.
		res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
		res.setHeader("Content-Type", file.contentType);
		res.setHeader("Accept-Ranges", "bytes");
		// Covers are replaced in place, so always recheck.
		res.setHeader("Cache-Control", kind === "cover" ? "no-cache" : "private, max-age=3600");

		if (await isCached(file)) {
			// sendFile handles Range requests itself, and keeps the headers set above.
			res.sendFile(cachePath(file), (err) => {
				if (err && !res.headersSent) fail(res, err);
			});
			return;
		}
		// Cache them all now so the video is ready when the song starts.
		for (const other of SONG_FILE_KINDS) {
			const sibling = other === kind ? file : await findFile(id, other);
			if (sibling && !(await isCached(sibling))) cacheInBackground(sibling);
		}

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
	} catch (err) {
		// Usually the player cancelling the request (e.g. when seeking).
		if (!res.headersSent) fail(res, err);
		else res.destroy();
	}
});
