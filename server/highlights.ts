// Highlight clips in GridFS. Only the party's host device uploads; party members and the
// signed-in accounts that were there can watch; downloading needs Premium.
import { pipeline } from "node:stream/promises";
import express, { type Request, type Response } from "express";
import mongoose from "mongoose";
import { PARTY_SESSION_HEADER, type HighlightClip } from "../shared/highlights.ts";
import type { Session } from "../shared/events.ts";
import { currentUser, signValue } from "./accounts.ts";
import { announceClip, sessionParty } from "./lobby.ts";
import { parseRange } from "./songs.ts";

const MAX_CLIP_SIZE = "40mb";
// Video links work this long; the lists hand out fresh ones.
const LINK_HOURS = 6;

interface ClipMeta {
	pin: string;
	partyName: string;
	queueItemId: string;
	songTitle: string;
	startMs: number;
	endMs: number;
	kind: HighlightClip["kind"];
	attempt: number;
	/** Signed-in accounts in the party when it was recorded. */
	accountIds: string[];
}

const bucket = () => {
	const db = mongoose.connection.db;
	if (!db) throw new Error("No database");
	return new mongoose.mongo.GridFSBucket(db, { bucketName: "clips" });
};
const files = () => mongoose.connection.collection("clips.files");

function partySession(req: Request) {
	try {
		return sessionParty(JSON.parse(req.get(PARTY_SESSION_HEADER) ?? "null") as Session | null);
	} catch {
		return null;
	}
}

const signed = (id: string, action: "video" | "download") => {
	const expires = Date.now() + LINK_HOURS * 3_600_000;
	return `/api/highlights/${id}/${action}?exp=${expires}&sig=${signValue(`${id}.${action}.${expires}`)}`;
};
const validLink = (req: Request<{ id: string }>, action: "video" | "download") =>
	Number(req.query.exp) > Date.now() && req.query.sig === signValue(`${req.params.id}.${action}.${req.query.exp}`);

function toClip(file: { _id: unknown; metadata?: ClipMeta; uploadDate?: Date }): HighlightClip {
	const id = String(file._id);
	const meta = file.metadata!;
	return {
		id,
		queueItemId: meta.queueItemId,
		songTitle: meta.songTitle,
		partyName: meta.partyName,
		startMs: meta.startMs,
		endMs: meta.endMs,
		kind: meta.kind,
		attempt: meta.attempt ?? 1,
		createdAt: (file.uploadDate ?? new Date()).toISOString(),
		url: signed(id, "video"),
		downloadUrl: signed(id, "download"),
	};
}

const fail = (res: Response, status: number, error: string, code?: string) => res.status(status).json({ error, code });

export const highlightsRouter = express.Router();

highlightsRouter.use((_req, res, next) => {
	if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) next();
	else fail(res, 503, "Highlights aren't available right now (no database).");
});

highlightsRouter.post("/", express.raw({ type: ["video/*"], limit: MAX_CLIP_SIZE }), async (req, res) => {
	const party = partySession(req);
	if (!party || party.role !== "host") return fail(res, 403, "Only the party's host screen records highlights.");
	if (!Buffer.isBuffer(req.body) || req.body.length === 0) return fail(res, 400, "Send the clip as the request body.");
	const metadata: ClipMeta = {
		pin: party.pin,
		partyName: party.name,
		queueItemId: String(req.query.queueItemId ?? ""),
		songTitle: String(req.query.songTitle ?? "").slice(0, 200),
		startMs: Number(req.query.startMs) || 0,
		endMs: Number(req.query.endMs) || 0,
		kind: req.query.kind === "hype" ? "hype" : "preset",
		attempt: Number(req.query.attempt) || 1,
		accountIds: party.accountIds,
	};
	const upload = bucket().openUploadStream(`${party.pin}/${metadata.queueItemId}`, {
		metadata: { ...metadata, contentType: req.get("content-type") },
	});
	await pipeline(async function* () {
		yield req.body as Buffer;
	}, upload);
	announceClip(party.pin);
	res.status(201).json({ id: String(upload.id) });
});

/** This party's clips, for anyone in it right now. */
highlightsRouter.get("/party", async (req, res) => {
	const party = partySession(req);
	if (!party) return fail(res, 403, "Only people in the party can see its highlights.");
	const found = await files().find({ "metadata.pin": party.pin }).sort({ uploadDate: 1 }).toArray();
	res.json({ clips: found.map((f) => toClip(f as never)) });
});

/** Clips from parties this account was in. */
highlightsRouter.get("/mine", async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	const found = await files().find({ "metadata.accountIds": user.id }).sort({ uploadDate: -1 }).limit(60).toArray();
	res.json({ clips: found.map((f) => toClip(f as never)) });
});

async function send(req: Request<{ id: string }>, res: Response, download: boolean) {
	const file = await files().findOne({ _id: new mongoose.Types.ObjectId(req.params.id) });
	if (!file) return fail(res, 404, "That clip is gone.");
	const type = (file.metadata as { contentType?: string } | undefined)?.contentType ?? "video/webm";
	res.setHeader("Content-Type", type);
	res.setHeader("Accept-Ranges", "bytes");
	res.setHeader("Cache-Control", "private, max-age=3600");
	if (download) {
		const extension = type.includes("mp4") ? "mp4" : "webm";
		res.setHeader("Content-Disposition", `attachment; filename="tara-oke-highlight.${extension}"`);
	}
	const range = !download && req.headers.range ? parseRange(req.headers.range, file.length) : null;
	if (range) {
		res.status(206);
		res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${file.length}`);
		res.setHeader("Content-Length", range.end - range.start + 1);
		await pipeline(bucket().openDownloadStream(file._id, { start: range.start, end: range.end + 1 }), res);
	} else {
		res.setHeader("Content-Length", file.length);
		await pipeline(bucket().openDownloadStream(file._id), res);
	}
}

highlightsRouter.get("/:id/video", async (req: Request<{ id: string }>, res) => {
	if (!mongoose.isValidObjectId(req.params.id) || !validLink(req, "video")) return fail(res, 403, "This link has expired.");
	await send(req, res, false).catch(() => res.headersSent ? res.destroy() : fail(res, 500, "Couldn't send the clip."));
});

highlightsRouter.get("/:id/download", async (req: Request<{ id: string }>, res) => {
	if (!mongoose.isValidObjectId(req.params.id) || !validLink(req, "download")) return fail(res, 403, "This link has expired.");
	const user = await currentUser(req);
	if (!user?.premium) return fail(res, 403, "Downloading highlights is a Premium feature.", "premium");
	await send(req, res, true).catch(() => res.headersSent ? res.destroy() : fail(res, 500, "Couldn't send the clip."));
});
