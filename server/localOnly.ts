import type { RequestHandler } from "express";

// Requests from the machine running the server. Read from the socket, so headers can't fake it.
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/** Songs can only be added or changed from the owner's own computer, never the deployed site. */
export const localOnly: RequestHandler = (req, res, next) => {
	if (LOOPBACK.has(req.socket.remoteAddress ?? "")) next();
	else res.status(403).json({ error: "Songs can only be added or changed on the owner's computer." });
};
