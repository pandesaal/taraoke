// Accounts: sign up, sign in, profile and photo. Passwords use scrypt; sessions are a signed cookie.
import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import express, { type Request, type Response } from "express";
import mongoose from "mongoose";
import {
	DISPLAY_NAME_MAX_LENGTH,
	PASSWORD_MIN_LENGTH,
	USERNAME_PATTERN,
	type Account,
} from "../shared/accounts.ts";
import { recentActivity } from "./history.ts";
import { linkPlayerToAccount } from "./lobby.ts";

const hash = promisify(scrypt) as (password: string, salt: string, length: number) => Promise<Buffer>;

const COOKIE = "taraoke_session";
const SESSION_DAYS = 30;
const AVATAR_TYPES = ["image/webp", "image/jpeg", "image/png"];
const AVATAR_MAX_BYTES = "300kb";

// Without SESSION_SECRET, sessions only last until the server restarts.
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString("hex");
if (!process.env.SESSION_SECRET) console.warn("[accounts] SESSION_SECRET isn't set; sign-ins end when the server restarts.");

const userSchema = new mongoose.Schema(
	{
		id: { type: String, required: true, unique: true },
		username: { type: String, required: true, unique: true },
		displayName: { type: String, required: true },
		passwordHash: { type: String, select: false },
		avatar: { type: String, default: null },
		avatarVersion: { type: Number, default: 0 },
		avatarImage: { type: Buffer, select: false },
		avatarType: { type: String, select: false },
		private: { type: Boolean, default: false },
		premium: { type: Boolean, default: false },
		favorites: { type: [String], default: [] },
	},
	{ timestamps: true },
);
export const UserModel = mongoose.model("User", userSchema, "users");
type UserDoc = InstanceType<typeof UserModel>;

function toAccount(user: UserDoc): Account {
	return {
		id: user.id,
		username: user.username,
		displayName: user.displayName,
		avatar: user.avatar ?? null,
		avatarVersion: user.avatarVersion ?? 0,
		private: user.private ?? false,
		premium: user.premium ?? false,
		favorites: user.favorites ?? [],
	};
}

// --- Sessions ---

const sign = (payload: string) => createHmac("sha256", SECRET).update(payload).digest("base64url");

/** The signed-in user's id, from a request's Cookie header (also used for socket connections). */
export function sessionUserId(cookieHeader: string | undefined): string | null {
	const raw = cookieHeader
		?.split(";")
		.map((part) => part.trim().split("="))
		.find(([name]) => name === COOKIE)?.[1];
	if (!raw) return null;
	const [userId, expires, signature] = decodeURIComponent(raw).split(".");
	if (!userId || !expires || !signature || Number(expires) < Date.now()) return null;
	const expected = Buffer.from(sign(`${userId}.${expires}`));
	const given = Buffer.from(signature);
	return expected.length === given.length && timingSafeEqual(expected, given) ? userId : null;
}

function startSession(req: Request, res: Response, userId: string) {
	const expires = Date.now() + SESSION_DAYS * 86_400_000;
	res.cookie(COOKIE, `${userId}.${expires}.${sign(`${userId}.${expires}`)}`, {
		httpOnly: true,
		sameSite: "lax",
		secure: req.secure || req.get("x-forwarded-proto") === "https",
		maxAge: SESSION_DAYS * 86_400_000,
		path: "/",
	});
}

// --- Passwords ---

async function hashPassword(password: string) {
	const salt = randomBytes(16).toString("hex");
	return `${salt}:${(await hash(password, salt, 64)).toString("hex")}`;
}

async function checkPassword(password: string, stored: string | undefined | null) {
	const [salt, key] = (stored ?? "").split(":");
	if (!salt || !key) return false;
	const given = await hash(password, salt, 64);
	return timingSafeEqual(given, Buffer.from(key, "hex"));
}

// --- Routes ---

export const accountsRouter = express.Router();

accountsRouter.use((_req, res, next) => {
	if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) next();
	else res.status(503).json({ error: "Accounts aren't available right now (no database)." });
});

const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });

async function currentUser(req: Request) {
	const id = sessionUserId(req.get("cookie"));
	return id ? UserModel.findOne({ id }) : null;
}

accountsRouter.get("/me", async (req, res) => {
	const user = await currentUser(req);
	res.json({ account: user ? toAccount(user) : null });
});

accountsRouter.post("/signup", express.json(), async (req, res) => {
	const username = String(req.body?.username ?? "").trim().toLowerCase();
	const password = String(req.body?.password ?? "");
	const displayName = String(req.body?.displayName ?? "").trim().slice(0, DISPLAY_NAME_MAX_LENGTH) || username;
	if (!USERNAME_PATTERN.test(username))
		return fail(res, 400, "Usernames are 3 to 20 letters, numbers, dots or underscores.");
	if (password.length < PASSWORD_MIN_LENGTH)
		return fail(res, 400, `Passwords need at least ${PASSWORD_MIN_LENGTH} characters.`);
	if (await UserModel.exists({ username })) return fail(res, 409, "That username is taken.");
	const user = await UserModel.create({
		id: randomUUID(),
		username,
		displayName,
		passwordHash: await hashPassword(password),
	});
	startSession(req, res, user.id);
	res.status(201).json({ account: toAccount(user) });
});

accountsRouter.post("/login", express.json(), async (req, res) => {
	const username = String(req.body?.username ?? "").trim().toLowerCase();
	const user = await UserModel.findOne({ username }).select("+passwordHash");
	if (!user || !(await checkPassword(String(req.body?.password ?? ""), user.passwordHash)))
		return fail(res, 401, "Wrong username or password.");
	startSession(req, res, user.id);
	res.json({ account: toAccount(user) });
});

accountsRouter.post("/logout", (_req, res) => {
	res.clearCookie(COOKIE, { path: "/" });
	res.json({ account: null });
});

accountsRouter.patch("/me", express.json(), async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	const { displayName, private: isPrivate, avatar } = req.body ?? {};
	if (typeof displayName === "string" && displayName.trim())
		user.displayName = displayName.trim().slice(0, DISPLAY_NAME_MAX_LENGTH);
	if (typeof isPrivate === "boolean") user.private = isPrivate;
	// A preset or none; photos come through PUT /me/avatar.
	if (avatar === null || (typeof avatar === "string" && /^preset:[\w#-]{1,40}$/.test(avatar))) user.avatar = avatar;
	await user.save();
	res.json({ account: toAccount(user) });
});

accountsRouter.put("/me/avatar", express.raw({ type: AVATAR_TYPES, limit: AVATAR_MAX_BYTES }), async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	if (!Buffer.isBuffer(req.body) || req.body.length === 0) return fail(res, 400, "Send the photo as a WebP, JPEG or PNG.");
	user.set({ avatarImage: req.body, avatarType: req.get("content-type"), avatar: "upload" });
	user.avatarVersion = (user.avatarVersion ?? 0) + 1;
	await user.save();
	res.json({ account: toAccount(user) });
});

// Links this device's party player to the signed-in account (see linkPlayerToAccount).
accountsRouter.post("/link", express.json(), async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	const { pin, playerId, token } = req.body ?? {};
	if (!linkPlayerToAccount({ pin: String(pin), playerId: String(playerId), token: String(token) }, toAccount(user)))
		return fail(res, 404, "That party has ended.");
	res.json({ account: toAccount(user) });
});

accountsRouter.put("/me/favorites/:songId", async (req: Request<{ songId: string }>, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	if (!user.favorites.includes(req.params.songId)) user.favorites.push(req.params.songId);
	await user.save();
	res.json({ account: toAccount(user) });
});

accountsRouter.delete("/me/favorites/:songId", async (req: Request<{ songId: string }>, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	user.favorites = user.favorites.filter((id) => id !== req.params.songId);
	await user.save();
	res.json({ account: toAccount(user) });
});

accountsRouter.get("/me/activity", async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	res.json({ activity: await recentActivity(user.id) });
});

accountsRouter.get("/users/:id/avatar", async (req: Request<{ id: string }>, res) => {
	const user = await UserModel.findOne({ id: req.params.id }).select("+avatarImage +avatarType");
	if (!user?.avatarImage) return fail(res, 404, "No photo.");
	res.setHeader("Content-Type", user.avatarType ?? "image/webp");
	// The URL carries the photo's version, so it can be cached for good.
	res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
	res.send(user.avatarImage);
});
