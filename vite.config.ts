import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Cross-origin isolation lets onnxruntime-web use multiple threads
// (SharedArrayBuffer), which makes vocal separation several times faster.
// Cross-origin resources must then be served with CORS, which the model and
// WASM CDNs (Hugging Face, jsDelivr) do.
const crossOriginIsolation = {
	"Cross-Origin-Opener-Policy": "same-origin",
	"Cross-Origin-Embedder-Policy": "require-corp",
};

// The Node server (npm run server). Proxied so the app and server share one
// origin: phones on the LAN or through an HTTPS tunnel reach both at one address.
const SERVER = process.env.SERVER_PROXY_TARGET ?? "http://localhost:3001";
const proxy = {
	"/api": SERVER,
	"/socket.io": { target: SERVER, ws: true },
};

// https://vite.dev/config/
export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: {
		headers: crossOriginIsolation,
		proxy,
		host: true,
		allowedHosts: [".ngrok-free.app", ".ngrok-free.dev", ".ngrok.app"],
	},
	preview: { headers: crossOriginIsolation, proxy },
	worker: { format: "es" },
	optimizeDeps: {
		// ffmpeg.wasm spawns its own worker from a relative URL, which breaks when pre-bundled.
		exclude: ["@ffmpeg/ffmpeg", "@ffmpeg/util"],
		// Pre-bundled at startup; otherwise Vite discovers them when the upload page
		// loads and reloads the page mid-way.
		include: ["onnxruntime-web", "idb-keyval"],
	},
});
