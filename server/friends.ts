// Friends: requests by username or friend code, and public profiles.
import { randomUUID } from "node:crypto";
import express, { type Request, type Response } from "express";
import mongoose from "mongoose";
import {
	FRIEND_CODE_PATTERN,
	FREE_GROUPS,
	GROUP_NAME_MAX_LENGTH,
	type FriendGroup,
	type FriendsList,
	type PublicProfile,
	type PublicUser,
	type Relation,
} from "../shared/accounts.ts";
import { currentUser, UserModel, type UserDoc } from "./accounts.ts";
import { recentActivity } from "./history.ts";

const SEARCH_LIMIT = 10;
const MIN_SEARCH_LENGTH = 2;

const friendshipSchema = new mongoose.Schema(
	{
		from: { type: String, required: true },
		to: { type: String, required: true },
		status: { type: String, enum: ["pending", "accepted"], required: true },
	},
	{ timestamps: true, versionKey: false },
);
friendshipSchema.index({ from: 1, to: 1 }, { unique: true });
friendshipSchema.index({ to: 1, status: 1 });
const FriendshipModel = mongoose.model("Friendship", friendshipSchema, "friendships");

const toPublic = (user: Pick<UserDoc, "id" | "username" | "displayName" | "avatar" | "avatarVersion">): PublicUser => ({
	id: user.id,
	username: user.username,
	displayName: user.displayName,
	avatar: user.avatar ?? null,
	avatarVersion: user.avatarVersion ?? 0,
});

/** Your friends' ids (accepted, either direction). */
export async function friendIds(userId: string): Promise<string[]> {
	const rows = await FriendshipModel.find({ status: "accepted", $or: [{ from: userId }, { to: userId }] }).lean();
	return rows.map((r) => (r.from === userId ? r.to : r.from));
}

async function relationOf(me: string | null, other: string): Promise<Relation> {
	if (!me) return "none";
	if (me === other) return "self";
	const row = await FriendshipModel.findOne({ $or: [{ from: me, to: other }, { from: other, to: me }] }).lean();
	if (!row) return "none";
	if (row.status === "accepted") return "friend";
	return row.from === me ? "outgoing" : "incoming";
}

async function usersById(ids: string[]) {
	const users = await UserModel.find({ id: { $in: ids } });
	return ids.map((id) => users.find((u) => u.id === id)).filter((u): u is UserDoc => Boolean(u)).map(toPublic);
}

export const friendsRouter = express.Router();

friendsRouter.use((_req, res, next) => {
	if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) next();
	else res.status(503).json({ error: "Friends aren't available right now (no database)." });
});

const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });

friendsRouter.get("/friends", async (req, res) => {
	const me = await currentUser(req);
	if (!me) return fail(res, 401, "Sign in first.");
	const rows = await FriendshipModel.find({ $or: [{ from: me.id }, { to: me.id }] }).lean();
	const other = (r: (typeof rows)[number]) => (r.from === me.id ? r.to : r.from);
	const list: FriendsList = {
		friends: await usersById(rows.filter((r) => r.status === "accepted").map(other)),
		incoming: await usersById(rows.filter((r) => r.status === "pending" && r.to === me.id).map(other)),
		outgoing: await usersById(rows.filter((r) => r.status === "pending" && r.from === me.id).map(other)),
	};
	res.json(list);
});

friendsRouter.get("/users/search", async (req, res) => {
	const me = await currentUser(req);
	const query = String(req.query.q ?? "").trim().toLowerCase();
	if (query.length < MIN_SEARCH_LENGTH) return res.json({ users: [] });
	const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const users = await UserModel.find({
		id: { $ne: me?.id ?? "" },
		$or: [{ username: { $regex: `^${escaped}` } }, { displayName: { $regex: escaped, $options: "i" } }],
	}).limit(SEARCH_LIMIT);
	const results = await Promise.all(
		users.map(async (u) => ({ ...toPublic(u), relation: await relationOf(me?.id ?? null, u.id) })),
	);
	res.json({ users: results });
});

friendsRouter.get("/users/by-code/:code", async (req: Request<{ code: string }>, res) => {
	const code = req.params.code.toUpperCase();
	if (!FRIEND_CODE_PATTERN.test(code)) return fail(res, 404, "No one has that friend code.");
	const user = await UserModel.findOne({ friendCode: code });
	if (!user) return fail(res, 404, "No one has that friend code.");
	const me = await currentUser(req);
	res.json({ user: { ...toPublic(user), relation: await relationOf(me?.id ?? null, user.id) } });
});

friendsRouter.post("/friends/request", express.json(), async (req, res) => {
	const me = await currentUser(req);
	if (!me) return fail(res, 401, "Sign in first.");
	const to = String(req.body?.userId ?? "");
	if (to === me.id || !(await UserModel.exists({ id: to }))) return fail(res, 404, "That account doesn't exist.");
	// They already asked you: asking back makes you friends.
	const theirs = await FriendshipModel.findOne({ from: to, to: me.id });
	if (theirs) {
		theirs.status = "accepted";
		await theirs.save();
	} else {
		await FriendshipModel.updateOne({ from: me.id, to }, { $setOnInsert: { status: "pending" } }, { upsert: true });
	}
	res.json({ relation: await relationOf(me.id, to) });
});

friendsRouter.post("/friends/accept", express.json(), async (req, res) => {
	const me = await currentUser(req);
	if (!me) return fail(res, 401, "Sign in first.");
	const from = String(req.body?.userId ?? "");
	const row = await FriendshipModel.findOneAndUpdate({ from, to: me.id, status: "pending" }, { status: "accepted" });
	if (!row) return fail(res, 404, "That request is gone.");
	res.json({ relation: "friend" });
});

/** Declines a request to you, cancels one you sent, or unfriends. */
friendsRouter.delete("/friends/:userId", async (req: Request<{ userId: string }>, res) => {
	const me = await currentUser(req);
	if (!me) return fail(res, 401, "Sign in first.");
	const other = req.params.userId;
	await FriendshipModel.deleteMany({ $or: [{ from: me.id, to: other }, { from: other, to: me.id }] });
	res.json({ relation: "none" });
});

friendsRouter.get("/users/:username/profile", async (req: Request<{ username: string }>, res) => {
	const user = await UserModel.findOne({ username: req.params.username.toLowerCase() });
	if (!user) return fail(res, 404, "No one has that username.");
	const me = await currentUser(req);
	const relation = await relationOf(me?.id ?? null, user.id);
	// Recent songs are for friends; their scores also need the account not to be private.
	const canSeeRecent = relation === "friend" || relation === "self";
	const scoresHidden = user.private && relation !== "self";
	const recent = canSeeRecent
		? (await recentActivity(user.id)).map((entry) => (scoresHidden ? { ...entry, score: 0 } : entry))
		: null;
	const profile: PublicProfile = {
		user: toPublic(user),
		relation,
		friendsCount: (await friendIds(user.id)).length,
		favorites: user.favorites ?? [],
		recent,
		scoresHidden,
	};
	res.json(profile);
});

// --- Groups ---

const groupSchema = new mongoose.Schema(
	{
		id: { type: String, required: true, unique: true },
		ownerId: { type: String, required: true, index: true },
		name: { type: String, required: true },
		memberIds: { type: [String], default: [] },
	},
	{ timestamps: true, versionKey: false },
);
const GroupModel = mongoose.model("Group", groupSchema, "groups");

/** The body's name and members, keeping only people who are still your friends. */
async function groupFields(ownerId: string, body: { name?: unknown; memberIds?: unknown }) {
	const name = String(body?.name ?? "").trim().slice(0, GROUP_NAME_MAX_LENGTH);
	const friends = new Set(await friendIds(ownerId));
	const memberIds = [...new Set(Array.isArray(body?.memberIds) ? body.memberIds.map(String) : [])].filter((id) => friends.has(id));
	return { name, memberIds };
}

async function groupsOf(ownerId: string): Promise<FriendGroup[]> {
	const [groups, friends] = await Promise.all([GroupModel.find({ ownerId }).sort({ createdAt: 1 }).lean(), friendIds(ownerId)]);
	const current = new Set(friends);
	const members = await usersById([...new Set(groups.flatMap((g) => g.memberIds))].filter((id) => current.has(id)));
	const byId = new Map(members.map((m) => [m.id, m]));
	return groups.map((g) => ({
		id: g.id,
		name: g.name,
		members: g.memberIds.flatMap((id) => byId.get(id) ?? []),
	}));
}

friendsRouter.get("/groups", async (req, res) => {
	const me = await currentUser(req);
	if (!me) return fail(res, 401, "Sign in first.");
	res.json({ groups: await groupsOf(me.id) });
});

friendsRouter.post("/groups", express.json(), async (req, res) => {
	const me = await currentUser(req);
	if (!me) return fail(res, 401, "Sign in first.");
	if (!me.premium && (await GroupModel.countDocuments({ ownerId: me.id })) >= FREE_GROUPS)
		return res.status(403).json({ error: "More than one group is a Premium feature.", code: "premium" });
	const fields = await groupFields(me.id, req.body);
	if (!fields.name) return fail(res, 400, "Give the group a name.");
	await GroupModel.create({ id: randomUUID(), ownerId: me.id, ...fields });
	res.status(201).json({ groups: await groupsOf(me.id) });
});

friendsRouter.put("/groups/:id", express.json(), async (req: Request<{ id: string }>, res) => {
	const me = await currentUser(req);
	if (!me) return fail(res, 401, "Sign in first.");
	const fields = await groupFields(me.id, req.body);
	if (!fields.name) return fail(res, 400, "Give the group a name.");
	const updated = await GroupModel.updateOne({ id: req.params.id, ownerId: me.id }, { $set: fields });
	if (!updated.matchedCount) return fail(res, 404, "That group doesn't exist.");
	res.json({ groups: await groupsOf(me.id) });
});

friendsRouter.delete("/groups/:id", async (req: Request<{ id: string }>, res) => {
	const me = await currentUser(req);
	if (!me) return fail(res, 401, "Sign in first.");
	await GroupModel.deleteOne({ id: req.params.id, ownerId: me.id });
	res.json({ groups: await groupsOf(me.id) });
});
