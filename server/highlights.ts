// Highlight clips: details in MongoDB, videos in the bucket. Both expire after CLIP_DAYS.
import { pipeline } from "node:stream/promises";
import express, { type Request, type Response } from "express";
import mongoose from "mongoose";
import { CLIP_DAYS, PARTY_SESSION_HEADER, type HighlightClip } from "../shared/highlights.ts";
import type { Session } from "../shared/events.ts";
import { currentUser, signValue } from "./accounts.ts";
import { announceClip, sessionParty } from "./lobby.ts";
import { parseRange } from "./fileCache.ts";
import { getObject, putObject, requireStorage } from "./storage.ts";

const MAX_CLIP_SIZE = "40mb";
// Video links work this long; the lists hand out fresh ones.
const LINK_HOURS = 6;

const CLIP_MS = CLIP_DAYS * 86_400_000;

const clipSchema = new mongoose.Schema(
	{
		pin: { type: String, required: true, index: true },
		partyName: String,
		queueItemId: String,
		songTitle: String,
		startMs: Number,
		endMs: Number,
		kind: { type: String, enum: ["preset", "hype"] },
		attempt: { type: Number, default: 1 },
		/** Signed-in accounts in the party when it was recorded. */
		accountIds: { type: [String], index: true },
		// The bucket deletes "clips/" after CLIP_DAYS too (a lifecycle rule).
		key: { type: String, required: true },
		size: { type: Number, required: true },
		contentType: String,
		createdAt: { type: Date, default: () => new Date(), expires: CLIP_DAYS * 86_400 },
	},
	{ versionKey: false },
);
export const ClipModel = mongoose.model("Clip", clipSchema, "clips");
type ClipDoc = InstanceType<typeof ClipModel>;

// TTL cleanup can lag, so lists skip expired clips themselves.
const fresh = () => ({ createdAt: { $gt: new Date(Date.now() - CLIP_MS) } });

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

function toClip(clip: ClipDoc): HighlightClip {
	const id = String(clip._id);
	return {
		id,
		queueItemId: clip.queueItemId ?? "",
		songTitle: clip.songTitle ?? "",
		partyName: clip.partyName ?? "",
		startMs: clip.startMs ?? 0,
		endMs: clip.endMs ?? 0,
		kind: clip.kind ?? "preset",
		attempt: clip.attempt ?? 1,
		createdAt: clip.createdAt.toISOString(),
		expiresAt: new Date(clip.createdAt.getTime() + CLIP_MS).toISOString(),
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
highlightsRouter.use(requireStorage);

highlightsRouter.post("/", express.raw({ type: ["video/*"], limit: MAX_CLIP_SIZE }), async (req, res) => {
	const party = partySession(req);
	if (!party || party.role !== "host") return fail(res, 403, "Only the party's host screen records highlights.");
	if (!Buffer.isBuffer(req.body) || req.body.length === 0) return fail(res, 400, "Send the clip as the request body.");
	const _id = new mongoose.Types.ObjectId();
	const key = `clips/${String(_id)}`;
	const contentType = req.get("content-type") ?? "video/webm";
	const size = await putObject(key, req.body, contentType);
	await ClipModel.create({
		_id,
		key,
		size,
		contentType,
		pin: party.pin,
		partyName: party.name,
		queueItemId: String(req.query.queueItemId ?? ""),
		songTitle: String(req.query.songTitle ?? "").slice(0, 200),
		startMs: Number(req.query.startMs) || 0,
		endMs: Number(req.query.endMs) || 0,
		kind: req.query.kind === "hype" ? "hype" : "preset",
		attempt: Number(req.query.attempt) || 1,
		accountIds: party.accountIds,
	});
	announceClip(party.pin);
	res.status(201).json({ id: String(_id) });
});

/** This party's clips, for anyone in it right now. */
highlightsRouter.get("/party", async (req, res) => {
	const party = partySession(req);
	if (!party) return fail(res, 403, "Only people in the party can see its highlights.");
	const found = await ClipModel.find({ pin: party.pin, ...fresh() }).sort({ createdAt: 1 });
	res.json({ clips: found.map(toClip) });
});

/** Clips from parties this account was in. */
highlightsRouter.get("/mine", async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	const found = await ClipModel.find({ accountIds: user.id, ...fresh() }).sort({ createdAt: -1 }).limit(60);
	res.json({ clips: found.map(toClip) });
});

async function send(req: Request<{ id: string }>, res: Response, download: boolean) {
	const file = await ClipModel.findOne({ _id: req.params.id, ...fresh() });
	if (!file) return fail(res, 404, "That clip is gone.");
	const type = file.contentType ?? "video/webm";
	res.setHeader("Content-Type", type);
	res.setHeader("Accept-Ranges", "bytes");
	res.setHeader("Cache-Control", "private, max-age=3600");
	if (download) {
		const extension = type.includes("mp4") ? "mp4" : "webm";
		res.setHeader("Content-Disposition", `attachment; filename="tara-oke-highlight.${extension}"`);
	}
	const range = !download && req.headers.range ? parseRange(req.headers.range, file.size) : null;
	if (range) {
		res.status(206);
		res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${file.size}`);
		res.setHeader("Content-Length", range.end - range.start + 1);
	} else {
		res.setHeader("Content-Length", file.size);
	}
	await pipeline(await getObject(file.key, range ?? undefined), res);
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
