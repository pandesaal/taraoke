import "./env.ts";
import { createServer } from "node:http";
import cors from "cors";
import express from "express";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "../shared/events.ts";
import { attachLobby } from "./lobby.ts";
import { connectSongs, songsRouter } from "./songs.ts";
import { prepareWhisper, transcribeToLrc } from "./transcribe.ts";

const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(cors());
app.get("/health", (_req, res) => {
	res.json({ ok: true });
});

// Body: the isolated vocals as a WAV file. Responds with LRC lyrics.
app.post("/api/transcribe", express.raw({ type: "audio/wav", limit: "100mb" }), async (req, res) => {
	if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
		res.status(400).json({ error: "Send the vocals as an audio/wav request body." });
		return;
	}
	try {
		res.json({ lrc: await transcribeToLrc(req.body) });
	} catch (err) {
		console.error("[whisper] Transcription failed:", err);
		res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
	}
});

app.use("/api/songs", songsRouter);

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
	cors: { origin: true },
});

attachLobby(io);

httpServer.listen(PORT, () => {
	console.log(`Lobby server listening on http://localhost:${PORT}`);
	connectSongs().catch((err) => console.error("[songs] Couldn't connect to MongoDB (set MONGODB_URI in .env):", err));
	// Gets the model and whisper.cpp ready now, so the first upload doesn't wait for it.
	prepareWhisper().catch((err) => console.error("[whisper] Setup failed:", err));
});
