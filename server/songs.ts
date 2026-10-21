// The songbook, stored in MongoDB so songs survive restarts and can be hosted
// online (e.g. MongoDB Atlas). Song details go in the "songs" collection
// (SongModel, through Mongoose); the video, backing track and vocals go in
// GridFS ("songFiles"), since they're larger than the 16 MB a document can hold.
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import express, { type Request, type Response } from "express";
import mongoose from "mongoose";
import { SONG_FILE_KINDS, type SongFileKind, type SongRecord, type SongUpdate } from "../shared/songs.ts";
import { SongModel } from "./songModel.ts";

const MONGODB_URI = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017";
const MONGODB_DB = process.env.MONGODB_DB ?? "taraoke";

interface FileMetadata {
	songId: string;
	kind: SongFileKind;
	contentType: string;
}

const connected = () => mongoose.connection.readyState === mongoose.ConnectionStates.connected;

export async function connectSongs() {
	await mongoose.connect(MONGODB_URI, { dbName: MONGODB_DB, serverSelectionTimeoutMS: 10_000 });
	await SongModel.init();
	await mongoose.connection.collection("songFiles.files").createIndex({ "metadata.songId": 1, "metadata.kind": 1 });
	console.log(`[songs] Connected to MongoDB database "${MONGODB_DB}"`);
	void cacheAllFiles();
}

/** Copies every song's files to disk ahead of time, one at a time, so no song has to load from the database when it's played. */
async function cacheAllFiles() {
	let copied = 0;
	for await (const file of bucket().find()) {
		if (await isCached(file)) continue;
		cacheInBackground(file);
		await copying.get(String(file._id));
		copied++;
	}
	if (copied > 0) console.log(`[songs] Cached ${copied} song files on disk`);
}

function bucket() {
	const db = mongoose.connection.db;
	if (!db) throw new Error("Not connected to the database");
	return new mongoose.mongo.GridFSBucket(db, { bucketName: "songFiles" });
}

type StoredFile = mongoose.mongo.GridFSFile;

// A hosted database is slow to stream from (over a second before the first byte
// from Atlas, and players make several requests), so the song started late or
// out of sync. Each file is copied to disk the first time it's played and served
// from there after. A re-upload gets a new file ID, so copies never go stale.
const CACHE_DIR = process.env.SONG_CACHE_DIR ?? path.join(tmpdir(), "taraoke-song-cache");
const fileLookups = new Map<string, StoredFile>();
const copying = new Map<string, Promise<void>>();

const cachePath = (file: StoredFile) => path.join(CACHE_DIR, String(file._id));

async function isCached(file: StoredFile) {
	try {
		return (await stat(cachePath(file))).size === file.length;
	} catch {
		return false;
	}
}

/** Copies the file to disk in the background, unless that's already happening. */
function cacheInBackground(file: StoredFile) {
	const key = String(file._id);
	if (copying.has(key)) return;
	const target = cachePath(file);
	const partial = `${target}.partial`;
	const copy = (async () => {
		await mkdir(CACHE_DIR, { recursive: true });
		await pipeline(bucket().openDownloadStream(file._id), createWriteStream(partial));
		await rename(partial, target);
	})()
		.catch(async (err) => {
			console.error(`[songs] Couldn't cache ${file.filename}:`, err);
			await rm(partial, { force: true });
		})
		.finally(() => copying.delete(key));
	copying.set(key, copy);
}

async function findFile(songId: string, kind: SongFileKind) {
	const key = `${songId}/${kind}`;
	const known = fileLookups.get(key);
	if (known) return known;
	const file = await bucket()
		.find({ "metadata.songId": songId, "metadata.kind": kind })
		.sort({ uploadDate: -1 })
		.limit(1)
		.next();
	if (file) fileLookups.set(key, file);
	return file;
}

async function deleteFiles(songId: string, kind?: SongFileKind) {
	const files = bucket();
	const filter = kind ? { "metadata.songId": songId, "metadata.kind": kind } : { "metadata.songId": songId };
	for (const k of kind ? [kind] : SONG_FILE_KINDS) fileLookups.delete(`${songId}/${k}`);
	for await (const file of files.find(filter)) {
		await files.delete(file._id);
		await rm(cachePath(file), { force: true });
	}
}

const isKind = (kind: string): kind is SongFileKind => (SONG_FILE_KINDS as readonly string[]).includes(kind);

function fail(res: Response, err: unknown) {
	console.error("[songs]", err);
	const message = err instanceof Error ? err.message : String(err);
	const invalid = err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError;
	const duplicate = err instanceof mongoose.mongo.MongoServerError && err.code === 11000;
	const status = invalid ? 400 : duplicate ? 409 : connected() ? 500 : 503;
	res.status(status).json({ error: message });
}

/** Parses a "bytes=start-end" Range header against a file's length. */
function parseRange(header: string, length: number) {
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
		const all = await SongModel.find({ files: { $all: [...SONG_FILE_KINDS] } }).sort({ createdAt: -1 });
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
songsRouter.post("/", express.json({ limit: "20mb" }), async (req, res) => {
	try {
		// The schema drops unknown fields and checks the rest.
		const song = await SongModel.create({ ...(req.body as Partial<SongRecord>), files: [] });
		res.status(201).json(song);
	} catch (err) {
		fail(res, err);
	}
});

songsRouter.patch("/:id", express.json({ limit: "20mb" }), async (req, res) => {
	const body = req.body as SongUpdate;
	const update: SongUpdate = {};
	for (const key of ["title", "artist", "lrc", "notes", "notesVersion"] as const) {
		if (body?.[key] !== undefined) Object.assign(update, { [key]: body[key] });
	}
	try {
		const song = await SongModel.findOneAndUpdate({ id: req.params.id }, { $set: update }, { new: true, runValidators: true });
		if (song) res.json(song);
		else res.status(404).json({ error: "Song not found" });
	} catch (err) {
		fail(res, err);
	}
});

songsRouter.delete("/:id", async (req, res) => {
	try {
		await SongModel.deleteOne({ id: req.params.id });
		await deleteFiles(req.params.id);
		res.status(204).end();
	} catch (err) {
		fail(res, err);
	}
});

// Body: the file itself, streamed straight into GridFS.
songsRouter.put("/:id/files/:kind", async (req: Request<{ id: string; kind: string }>, res) => {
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
		await deleteFiles(id, kind);
		const metadata: FileMetadata = {
			songId: id,
			kind,
			contentType: req.headers["content-type"] ?? "application/octet-stream",
		};
		await pipeline(req, bucket().openUploadStream(`${id}/${kind}`, { metadata }));
		fileLookups.delete(`${id}/${kind}`);
		await SongModel.updateOne({ id }, { $addToSet: { files: kind } });
		res.status(204).end();
	} catch (err) {
		fail(res, err);
	}
});

// Supports Range requests, so videos can be seeked without downloading them whole.
// Served from the disk copy once there is one (see cacheInBackground).
songsRouter.get("/:id/files/:kind", async (req: Request<{ id: string; kind: string }>, res) => {
	const { id, kind } = req.params;
	if (!isKind(kind)) {
		res.status(400).json({ error: `Unknown file kind "${kind}"` });
		return;
	}
	try {
		const file = await findFile(id, kind);
		if (!file) {
			res.status(404).json({ error: "File not found" });
			return;
		}
		const metadata = file.metadata as FileMetadata;
		// The web app is cross-origin isolated (see vite.config.ts), so media from
		// this server must opt in to being embedded there.
		res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
		res.setHeader("Content-Type", metadata.contentType);
		res.setHeader("Accept-Ranges", "bytes");
		res.setHeader("Cache-Control", "private, max-age=3600");

		if (await isCached(file)) {
			// sendFile handles Range requests itself, and keeps the headers set above.
			res.sendFile(cachePath(file), (err) => {
				if (err && !res.headersSent) fail(res, err);
			});
			return;
		}
		// The player asks for the files one at a time; copy them all now, so the video
		// is ready by the time the song starts.
		for (const other of SONG_FILE_KINDS) {
			const sibling = other === kind ? file : await findFile(id, other);
			if (sibling && !(await isCached(sibling))) cacheInBackground(sibling);
		}

		const range = req.headers.range && parseRange(req.headers.range, file.length);
		if (req.headers.range && !range) {
			res.status(416).setHeader("Content-Range", `bytes */${file.length}`).end();
			return;
		}
		let stream: Readable;
		if (range) {
			res.status(206);
			res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${file.length}`);
			res.setHeader("Content-Length", range.end - range.start + 1);
			stream = bucket().openDownloadStream(file._id, { start: range.start, end: range.end + 1 });
		} else {
			res.setHeader("Content-Length", file.length);
			stream = bucket().openDownloadStream(file._id);
		}
		await pipeline(stream, res);
	} catch (err) {
		// Usually the player cancelling the request (e.g. when seeking).
		if (!res.headersSent) fail(res, err);
		else res.destroy();
	}
});
