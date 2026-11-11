// Estimates the server's clock, so every device works out the same song time
// from the host's playback reports. Classic ping/pong: the reply was stamped
// roughly halfway through the round trip, and the fastest round trips are the
// most trustworthy.
import type { Playback } from "../../shared/events";
import type { LobbySocket } from "./socket";

const SAMPLES_KEPT = 8;
const RESYNC_MS = 15_000;

let offsetMs = 0;
let samples: { rttMs: number; offsetMs: number }[] = [];

/** Server time now, in ms. */
export function serverNow() {
	return Date.now() + offsetMs;
}

function ping(socket: LobbySocket) {
	const sentAt = Date.now();
	socket.emit("time:ping", (serverTime) => {
		const receivedAt = Date.now();
		const rttMs = receivedAt - sentAt;
		samples.push({ rttMs, offsetMs: serverTime - (sentAt + rttMs / 2) });
		samples = samples.slice(-SAMPLES_KEPT);
		offsetMs = samples.reduce((best, sample) => (sample.rttMs < best.rttMs ? sample : best)).offsetMs;
	});
}

/** Starts syncing with the server while the socket is connected. Returns a stop function. */
export function startClockSync(socket: LobbySocket) {
	let timers: number[] = [];
	const burst = () => {
		// A few quick pings on connect, then one every so often to follow drift.
		for (let i = 0; i < 5; i++) timers.push(window.setTimeout(() => ping(socket), i * 200));
	};
	const onConnect = () => {
		samples = [];
		burst();
	};
	socket.on("connect", onConnect);
	if (socket.connected) onConnect();
	const interval = window.setInterval(() => socket.connected && ping(socket), RESYNC_MS);
	return () => {
		socket.off("connect", onConnect);
		window.clearInterval(interval);
		for (const timer of timers) window.clearTimeout(timer);
		timers = [];
	};
}

/** Song time the host is at right now, according to its last report. */
export function playbackTimeMs(playback: Playback) {
	if (playback.status !== "playing") return playback.positionMs;
	return playback.positionMs + (serverNow() - playback.at) * playback.rate;
}
