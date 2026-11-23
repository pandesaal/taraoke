// Background clips for audio-only songs: the index, and the clips themselves.
import express, { type Request } from "express";
import { BACKGROUNDS_INDEX_KEY, BACKGROUNDS_PREFIX, type BackgroundClip } from "../shared/backgrounds.ts";
import { cached, cacheInBackground, isCached, sendStored } from "./fileCache.ts";
import { getObject, requireStorage, storageReady } from "./storage.ts";

// The sync script rewrites the index rarely, so it's reread every minute.
const INDEX_TTL_MS = 60_000;
let index: { clips: BackgroundClip[]; at: number } | null = null;

async function readIndex(): Promise<BackgroundClip[]> {
	if (index && Date.now() - index.at < INDEX_TTL_MS) return index.clips;
	let clips: BackgroundClip[] = [];
	try {
		const chunks: Buffer[] = [];
		for await (const chunk of await getObject(BACKGROUNDS_INDEX_KEY)) chunks.push(chunk as Buffer);
		clips = JSON.parse(Buffer.concat(chunks).toString("utf8")) as BackgroundClip[];
	} catch (err) {
		// No index yet: there are no clips.
		if ((err as { name?: string }).name !== "NoSuchKey") console.error("[backgrounds] Couldn't read the index:", err);
	}
	// None yet: check again next time, so a first sync shows up right away.
	index = clips.length > 0 ? { clips, at: Date.now() } : null;
	return clips;
}

/** Caches every clip on disk, one at a time, so the first song's background loads fast. */
export async function warmBackgrounds() {
	if (!storageReady()) return;
	let copied = 0;
	for (const clip of await readIndex()) {
		const file = { key: `${BACKGROUNDS_PREFIX}${clip.name}`, size: clip.size, contentType: "video/mp4" };
		if (await isCached(file)) continue;
		cacheInBackground(file);
		await cached(file);
		copied++;
	}
	if (copied > 0) console.log(`[backgrounds] Cached ${copied} clips`);
}

export const backgroundsRouter = express.Router();

backgroundsRouter.get("/", requireStorage, async (_req, res) => {
	res.setHeader("Cache-Control", "no-cache");
	res.json(await readIndex());
});

backgroundsRouter.get("/:name", requireStorage, async (req: Request<{ name: string }>, res) => {
	const clip = (await readIndex()).find((c) => c.name === req.params.name);
	if (!clip) {
		res.status(404).json({ error: "Clip not found" });
		return;
	}
	try {
		// A clip changed by the sync gets a new size, so the cache is redone.
		await sendStored(req, res, { key: `${BACKGROUNDS_PREFIX}${clip.name}`, size: clip.size, contentType: "video/mp4" }, "max-age=3600");
	} catch (err) {
		if (!res.headersSent) res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
		else res.destroy();
	}
});
