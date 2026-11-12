// Mongoose model for a song's details (see SongRecord). Its media files are
// kept in GridFS instead (see songs.ts).
import mongoose from "mongoose";
import { SONG_FILE_KINDS, type SongRecord } from "../shared/songs.ts";

const noteSchema = new mongoose.Schema(
	{
		startMs: { type: Number, required: true },
		endMs: { type: Number, required: true },
		midi: { type: Number, required: true },
	},
	{ _id: false },
);

const songSchema = new mongoose.Schema<SongRecord>(
	{
		id: { type: String, required: true, unique: true },
		title: { type: String, required: true },
		artist: { type: String, default: "" },
		createdAt: { type: Number, default: () => Date.now() },
		lrc: { type: String, required: true },
		notes: { type: [noteSchema], default: undefined },
		notesVersion: Number,
		lyricsSource: { type: String, enum: ["lrclib", "whisper"] },
		cover: { type: String, enum: ["itunes", "none"] },
		videoType: { type: String, default: "" },
		videoName: { type: String, default: "" },
		files: { type: [String], enum: SONG_FILE_KINDS, default: [] },
	},
	{
		versionKey: false,
		// Sent as a SongRecord: songs are identified by `id`, not Mongo's `_id`.
		toJSON: {
			transform: (_doc, ret: Record<string, unknown>) => {
				delete ret._id;
				return ret;
			},
		},
	},
);

export const SongModel = mongoose.model<SongRecord>("Song", songSchema, "songs");
