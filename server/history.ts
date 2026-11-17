// Signed-in singers' scores, one entry per song they sang in a party.
import mongoose from "mongoose";
import type { HistoryEntry } from "../shared/accounts.ts";

const historySchema = new mongoose.Schema(
	{
		userId: { type: String, required: true },
		/** One entry per queued song, so a re-sent final score updates it. */
		queueItemId: { type: String, required: true },
		songId: String,
		title: String,
		artist: String,
		score: Number,
		party: String,
		at: Date,
	},
	{ versionKey: false },
);
historySchema.index({ userId: 1, queueItemId: 1 }, { unique: true });
historySchema.index({ userId: 1, at: -1 });

const HistoryModel = mongoose.model("History", historySchema, "history");

const connected = () => mongoose.connection.readyState === mongoose.ConnectionStates.connected;

export function recordScore(userId: string, entry: Omit<HistoryEntry, "at"> & { queueItemId: string }) {
	if (!connected()) return;
	HistoryModel.updateOne({ userId, queueItemId: entry.queueItemId }, { $set: { ...entry, at: new Date() } }, { upsert: true }).catch(
		(err) => console.error("[history] Couldn't save a score:", err),
	);
}

export async function recentActivity(userId: string, limit = 20): Promise<HistoryEntry[]> {
	const entries = await HistoryModel.find({ userId }).sort({ at: -1 }).limit(limit).lean();
	return entries.map((e) => ({
		songId: e.songId ?? "",
		title: e.title ?? "",
		artist: e.artist ?? "",
		score: e.score ?? 0,
		party: e.party ?? "",
		at: (e.at ?? new Date()).toISOString(),
	}));
}
