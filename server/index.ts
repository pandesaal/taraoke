import "./env.ts";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import cors from "cors";
import express from "express";
import { Server } from "socket.io";
import type { ClientToServerEvents, RoomState, ServerToClientEvents } from "../shared/events.ts";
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

const rooms = new Map<string, RoomState>();

function newPin() {
	let pin: string;
	do {
		pin = String(Math.floor(100000 + Math.random() * 900000));
	} while (rooms.has(pin));
	return pin;
}

io.on("connection", (socket) => {
	let room: RoomState | undefined;

	const broadcast = () => {
		if (room) io.to(room.pin).emit("room:state", room);
	};

	socket.on("room:create", (name, ack) => {
		room = { pin: newPin(), players: [], queue: [], scores: [] };
		rooms.set(room.pin, room);
		room.players.push({ id: socket.id, name, role: "host" });
		void socket.join(room.pin);
		ack({ ok: true, state: room });
	});

	socket.on("room:join", (pin, name, ack) => {
		const target = rooms.get(pin);
		if (!target) {
			ack({ ok: false, error: "Room not found" });
			return;
		}
		room = target;
		room.players.push({ id: socket.id, name, role: "singer" });
		void socket.join(room.pin);
		ack({ ok: true, state: room });
		broadcast();
	});

	// Everyone in the lobby can add songs, not just the host.
	socket.on("queue:add", (title) => {
		if (!room) return;
		const player = room.players.find((p) => p.id === socket.id);
		room.queue.push({ id: randomUUID(), title, addedBy: player?.name ?? "Unknown" });
		broadcast();
	});

	socket.on("queue:next", () => {
		if (!room) return;
		room.queue.shift();
		broadcast();
	});

	socket.on("score:submit", (songId, points) => {
		if (!room) return;
		room.scores.push({ playerId: socket.id, songId, points });
		broadcast();
	});

	socket.on("disconnect", () => {
		if (!room) return;
		room.players = room.players.filter((p) => p.id !== socket.id);
		if (room.players.length === 0) rooms.delete(room.pin);
		else broadcast();
	});
});

httpServer.listen(PORT, () => {
	console.log(`Lobby server listening on http://localhost:${PORT}`);
	connectSongs().catch((err) => console.error("[songs] Couldn't connect to MongoDB (set MONGODB_URI in .env):", err));
	// Gets the model and whisper.cpp ready now, so the first upload doesn't wait for it.
	prepareWhisper().catch((err) => console.error("[whisper] Setup failed:", err));
});
