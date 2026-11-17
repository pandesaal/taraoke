import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Cross-origin isolation lets onnxruntime-web use threads, for faster vocal separation.
const crossOriginIsolation = {
	"Cross-Origin-Opener-Policy": "same-origin",
	"Cross-Origin-Embedder-Policy": "require-corp",
};

// The Node server (npm run server).
const SERVER = process.env.SERVER_PROXY_TARGET ?? "http://localhost:3001";
const proxy = {
	// xfwd: the server sees the app's own address (for Google sign-in's return address).
	"/api": { target: SERVER, changeOrigin: true, xfwd: true },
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
		// Pre-bundled at startup; otherwise Vite discovers them when the upload page loads and reloads the page mid-way.
		include: ["onnxruntime-web", "idb-keyval"],
	},
});
