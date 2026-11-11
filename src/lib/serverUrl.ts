// The Node server: lobby (Socket.IO), songbook and lyrics transcription. Empty
// means the same origin as the app (Vite proxies /api and /socket.io to it in
// development, see vite.config.ts).
export const SERVER_URL: string = import.meta.env.VITE_SERVER_URL ?? "";
