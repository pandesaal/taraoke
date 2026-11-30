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
import { parseVoiceRange } from "../shared/voice.ts";
import { recentActivity } from "./history.ts";
import { deleteObject, getObject, putObject, requireStorage } from "./storage.ts";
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
		/** The photo's place in the bucket. */
		avatarKey: { type: String, select: false },
		avatarType: { type: String, select: false },
		private: { type: Boolean, default: false },
		premium: { type: Boolean, default: false },
		favorites: { type: [String], default: [] },
		googleId: { type: String, index: { unique: true, sparse: true } },
		friendCode: { type: String, index: { unique: true, sparse: true }, default: newFriendCode },
		voiceRange: { type: new mongoose.Schema({ lowMidi: Number, highMidi: Number }, { _id: false }), default: null },
	},
	{ timestamps: true },
);
export const UserModel = mongoose.model("User", userSchema, "users");
export type UserDoc = InstanceType<typeof UserModel>;

// No 0/O or 1/I, so codes read out loud or typed from a screen don't get mixed up.
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newFriendCode() {
	return Array.from(randomBytes(8), (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join("");
}

export function toAccount(user: UserDoc): Account {
	return {
		id: user.id,
		username: user.username,
		displayName: user.displayName,
		avatar: user.avatar ?? null,
		avatarVersion: user.avatarVersion ?? 0,
		private: user.private ?? false,
		premium: user.premium ?? false,
		favorites: user.favorites ?? [],
		friendCode: user.friendCode ?? "",
		voiceRange: parseVoiceRange(user.voiceRange),
	};
}

// --- Sessions ---

const sign = (payload: string) => createHmac("sha256", SECRET).update(payload).digest("base64url");
/** Signs links that need no cookie or session, like highlight videos. */
export const signValue = sign;

/** The user id in a session token, if it's valid and unexpired. */
export function tokenUserId(token: unknown): string | null {
	if (typeof token !== "string" || !token) return null;
	const [userId, expires, signature] = token.split(".");
	if (!userId || !expires || !signature || Number(expires) < Date.now()) return null;
	const expected = Buffer.from(sign(`${userId}.${expires}`));
	const given = Buffer.from(signature);
	return expected.length === given.length && timingSafeEqual(expected, given) ? userId : null;
}

/** The signed-in user's id, from a request's Cookie header (also used for socket connections). */
export function sessionUserId(cookieHeader: string | undefined): string | null {
	const raw = cookieHeader
		?.split(";")
		.map((part) => part.trim().split("="))
		.find(([name]) => name === COOKIE)?.[1];
	return raw ? tokenUserId(decodeURIComponent(raw)) : null;
}

// The app sends the token as a header when it's on another site (cookies don't cross sites).
function requestUserId(req: Request) {
	const bearer = req.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
	return tokenUserId(bearer) ?? sessionUserId(req.get("cookie"));
}

/** Signs the user in; returns the token for the app to keep. */
function startSession(req: Request, res: Response, userId: string) {
	const expires = Date.now() + SESSION_DAYS * 86_400_000;
	const token = `${userId}.${expires}.${sign(`${userId}.${expires}`)}`;
	res.cookie(COOKIE, token, {
		httpOnly: true,
		sameSite: "lax",
		secure: req.secure || req.get("x-forwarded-proto") === "https",
		maxAge: SESSION_DAYS * 86_400_000,
		path: "/",
	});
	return token;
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

export async function currentUser(req: Request) {
	const id = requestUserId(req);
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
	const token = startSession(req, res, user.id);
	res.status(201).json({ account: toAccount(user), token });
});

accountsRouter.post("/login", express.json(), async (req, res) => {
	const username = String(req.body?.username ?? "").trim().toLowerCase();
	const user = await UserModel.findOne({ username }).select("+passwordHash");
	if (!user || !(await checkPassword(String(req.body?.password ?? ""), user.passwordHash)))
		return fail(res, 401, "Wrong username or password.");
	const token = startSession(req, res, user.id);
	res.json({ account: toAccount(user), token });
});

accountsRouter.post("/logout", (_req, res) => {
	res.clearCookie(COOKIE, { path: "/" });
	res.json({ account: null });
});

accountsRouter.patch("/me", express.json(), async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	const { displayName, private: isPrivate, avatar, voiceRange } = req.body ?? {};
	if (typeof displayName === "string" && displayName.trim())
		user.displayName = displayName.trim().slice(0, DISPLAY_NAME_MAX_LENGTH);
	if (typeof isPrivate === "boolean") user.private = isPrivate;
	// A preset or none; photos come through PUT /me/avatar.
	if (avatar === null || (typeof avatar === "string" && /^preset:[\w#-]{1,40}$/.test(avatar))) user.avatar = avatar;
	// null clears it; a range that doesn't parse is ignored.
	if (voiceRange === null) user.set("voiceRange", null);
	else if (parseVoiceRange(voiceRange)) user.set("voiceRange", parseVoiceRange(voiceRange));
	await user.save();
	res.json({ account: toAccount(user) });
});

/** Saves a photo under a new key, then deletes the one it replaces. */
async function savePhoto(userId: string, photo: Buffer, contentType: string) {
	const key = `avatars/${userId}-${randomUUID()}`;
	await putObject(key, photo, contentType);
	const before = await UserModel.findOneAndUpdate(
		{ id: userId },
		{ $set: { avatarKey: key, avatarType: contentType, avatar: "upload" }, $inc: { avatarVersion: 1 } },
		{ projection: { avatarKey: 1 } },
	);
	if (before?.avatarKey) await deleteObject(before.avatarKey);
}

accountsRouter.put("/me/avatar", requireStorage, express.raw({ type: AVATAR_TYPES, limit: AVATAR_MAX_BYTES }), async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	if (!Buffer.isBuffer(req.body) || req.body.length === 0) return fail(res, 400, "Send the photo as a WebP, JPEG or PNG.");
	await savePhoto(user.id, req.body, req.get("content-type") ?? "image/webp");
	res.json({ account: toAccount((await UserModel.findOne({ id: user.id }))!) });
});

// Demo checkout: no real payment.
accountsRouter.post("/me/premium", express.json(), async (req, res) => {
	const user = await currentUser(req);
	if (!user) return fail(res, 401, "Sign in first.");
	user.premium = req.body?.on !== false;
	await user.save();
	res.json({ account: toAccount(user) });
});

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

accountsRouter.get("/users/:id/avatar", requireStorage, async (req: Request<{ id: string }>, res) => {
	const user = await UserModel.findOne({ id: req.params.id }).select("+avatarKey +avatarType");
	if (!user?.avatarKey) return fail(res, 404, "No photo.");
	const photo = await getObject(user.avatarKey).catch(() => null);
	if (!photo) return fail(res, 404, "No photo.");
	res.setHeader("Content-Type", user.avatarType ?? "image/webp");
	// The URL carries the photo's version, so it can be cached for good.
	res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
	photo.on("error", () => res.destroy()).pipe(res);
});

// --- Google sign-in (only when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set) ---

const GOOGLE_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_SECRET = process.env.GOOGLE_CLIENT_SECRET;
// Where the web app lives when it's a separate site from this server (e.g. a Render static site).
const WEB_APP_URL = (process.env.WEB_APP_URL ?? "").replace(/\/$/, "");
const OAUTH_COOKIE = "taraoke_oauth";
const OAUTH_MINUTES = 10;

accountsRouter.get("/config", (_req, res) => {
	res.json({ google: Boolean(GOOGLE_ID && GOOGLE_SECRET) });
});

/** This app's address as the browser sees it, for Google's redirect (APP_URL overrides it). */
function appUrl(req: Request) {
	if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
	const proto = req.get("x-forwarded-proto")?.split(",")[0] ?? req.protocol;
	return `${proto}://${req.get("x-forwarded-host") ?? req.get("host")}`;
}

const redirectUri = (req: Request) => `${appUrl(req)}/api/account/google/callback`;
// Only paths on this site, so the sign-in can't send people elsewhere.
const safeBack = (back: unknown) => (typeof back === "string" && /^\/(?!\/)/.test(back) ? back : "/profile");

accountsRouter.get("/google/start", (req, res) => {
	if (!GOOGLE_ID || !GOOGLE_SECRET) return fail(res, 404, "Google sign-in isn't set up.");
	const state = randomBytes(16).toString("base64url");
	res.cookie(OAUTH_COOKIE, `${state}|${safeBack(req.query.back)}`, {
		httpOnly: true,
		sameSite: "lax",
		secure: req.secure || req.get("x-forwarded-proto") === "https",
		maxAge: OAUTH_MINUTES * 60_000,
		path: "/api/account/google",
	});
	const params = new URLSearchParams({
		client_id: GOOGLE_ID,
		redirect_uri: redirectUri(req),
		response_type: "code",
		scope: "openid email profile",
		state,
		prompt: "select_account",
	});
	res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

interface GoogleProfile {
	sub: string;
	email?: string;
	name?: string;
	picture?: string;
}

/** A free username from the Google email, e.g. "maria.santos" or "maria.santos42". */
async function freeUsername(profile: GoogleProfile) {
	const base =
		(profile.email?.split("@")[0] ?? profile.name ?? "singer")
			.toLowerCase()
			.replace(/[^a-z0-9_.]/g, "")
			.slice(0, 16) || "singer";
	const padded = base.length < 3 ? `${base}___`.slice(0, 3) : base;
	for (let i = 0; i < 20; i++) {
		const name = i === 0 ? padded : `${padded}${Math.floor(Math.random() * 1000)}`;
		if (!(await UserModel.exists({ username: name }))) return name;
	}
	return `singer${randomBytes(3).toString("hex")}`;
}

accountsRouter.get("/google/callback", async (req, res) => {
	const raw = req
		.get("cookie")
		?.split(";")
		.map((part) => part.trim().split("="))
		.find(([name]) => name === OAUTH_COOKIE)?.[1];
	const saved = raw ? decodeURIComponent(raw) : "";
	const split = saved.indexOf("|");
	const [state, back] = split === -1 ? ["", ""] : [saved.slice(0, split), safeBack(saved.slice(split + 1))];
	res.clearCookie(OAUTH_COOKIE, { path: "/api/account/google" });
	const failed = () => res.redirect(`${WEB_APP_URL}/account?error=google`);
	if (!GOOGLE_ID || !GOOGLE_SECRET || !state || req.query.state !== state || typeof req.query.code !== "string")
		return failed();

	try {
		const tokens = await fetch("https://oauth2.googleapis.com/token", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				code: req.query.code,
				client_id: GOOGLE_ID,
				client_secret: GOOGLE_SECRET,
				redirect_uri: redirectUri(req),
				grant_type: "authorization_code",
			}),
		}).then((r) => r.json() as Promise<{ id_token?: string; error_description?: string }>);
		if (!tokens.id_token) throw new Error(tokens.error_description ?? "No ID token");
		// Straight from Google over HTTPS with our secret, so its contents can be trusted.
		const profile = JSON.parse(Buffer.from(String(tokens.id_token).split(".")[1], "base64url").toString()) as GoogleProfile;
		if (!profile.sub) throw new Error("No Google account id");

		let user = await UserModel.findOne({ googleId: profile.sub });
		if (!user) {
			user = await UserModel.create({
				id: randomUUID(),
				username: await freeUsername(profile),
				displayName: (profile.name ?? "Singer").slice(0, DISPLAY_NAME_MAX_LENGTH),
				googleId: profile.sub,
			});
			// Copied here, so it loads like any uploaded photo (the app blocks other sites' images).
			if (profile.picture) {
				const photo = await fetch(profile.picture).catch(() => null);
				if (photo?.ok) {
					const image = Buffer.from(await photo.arrayBuffer());
					await savePhoto(user.id, image, photo.headers.get("content-type") ?? "image/jpeg").catch((err) =>
						console.error("[accounts] Couldn't save the Google photo:", err),
					);
				}
			}
		}
		const token = startSession(req, res, user.id);
		// In the fragment, so it never reaches a server; the app saves it and clears the address.
		res.redirect(`${WEB_APP_URL}${back || "/profile"}#session=${encodeURIComponent(token)}`);
	} catch (err) {
		console.error("[accounts] Google sign-in failed:", err);
		failed();
	}
});
