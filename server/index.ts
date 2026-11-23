import "./env.ts";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "../shared/events.ts";
import { accountsRouter } from "./accounts.ts";
import { backgroundsRouter, warmBackgrounds } from "./backgrounds.ts";
import { friendsRouter } from "./friends.ts";
import { highlightsRouter } from "./highlights.ts";
import { attachLobby } from "./lobby.ts";
import { attachSocial } from "./social.ts";
import { localOnly } from "./localOnly.ts";
import { connectSongs, songsRouter } from "./songs.ts";
import { prepareWhisper, transcribe } from "./transcribe.ts";

const PORT = Number(process.env.PORT ?? 3001);

const app = express();
// Reflects the app's origin, so it can send credentials from another site.
app.use(cors({ origin: true, credentials: true }));
// The app may be on another origin (VITE_SERVER_URL) and is cross-origin isolated.
app.use((_req, res, next) => {
	res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
	next();
});
// Also under /api, which the dev server proxies.
app.get(["/health", "/api/health"], (_req, res) => {
	res.json({ ok: true });
});

// Body: the isolated vocals as a WAV file; ?language= the song's, if known. Responds with LRC lyrics.
app.post("/api/transcribe", localOnly, express.raw({ type: "audio/wav", limit: "100mb" }), async (req, res) => {
	if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
		res.status(400).json({ error: "Send the vocals as an audio/wav request body." });
		return;
	}
	try {
		const language = typeof req.query.language === "string" ? req.query.language : undefined;
		res.json(await transcribe(req.body, language));
	} catch (err) {
		console.error("[whisper] Transcription failed:", err);
		res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
	}
});

app.use("/api/songs", songsRouter);
app.use("/api/backgrounds", backgroundsRouter);
app.use("/api/account", friendsRouter);
app.use("/api/account", accountsRouter);
app.use("/api/highlights", highlightsRouter);

// Serves the built web app when there is one, so the app and server share one address.
const WEB_APP = fileURLToPath(new URL("../dist", import.meta.url));
if (existsSync(`${WEB_APP}/index.html`)) {
	// Same as the dev server (vite.config.ts): lets vocal separation use several threads.
	app.use((_req, res, next) => {
		res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
		res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
		next();
	});
	app.use(express.static(WEB_APP, { index: false }));
	app.get("/{*page}", (_req, res) => {
		res.sendFile(`${WEB_APP}/index.html`);
	});
}

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
	cors: { origin: true, credentials: true },
});

attachLobby(io);
attachSocial(io as unknown as Server);

httpServer.listen(PORT, () => {
	console.log(`Lobby server listening on http://localhost:${PORT}`);
	connectSongs().catch((err) => console.error("[songs] Couldn't connect to MongoDB (set MONGODB_URI in .env):", err));
	warmBackgrounds().catch((err) => console.error("[backgrounds] Couldn't cache clips:", err));
	// Uploads are local-only, so the deployed server skips whisper (it needs too much memory).
	if (process.env.NODE_ENV !== "production")
		prepareWhisper().catch((err) => console.error("[whisper] Setup failed:", err));
});
