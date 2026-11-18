// Mongoose model for a song's details (see SongRecord).
import mongoose from "mongoose";
import { guessLanguage, SONG_LANGUAGES } from "../shared/language.ts";
import { LYRICS_SOURCES, SONG_FILE_KINDS, type SongRecord, type StoredFileKind } from "../shared/songs.ts";
import type { StoredObject } from "./storage.ts";

/** A song as saved: its files' places in the bucket are kept here, not sent. */
export type SongDoc = Omit<SongRecord, "files"> & { storage?: Partial<Record<StoredFileKind, StoredObject>> };

const noteSchema = new mongoose.Schema(
	{
		startMs: { type: Number, required: true },
		endMs: { type: Number, required: true },
		midi: { type: Number, required: true },
	},
	{ _id: false },
);

const storedSchema = new mongoose.Schema(
	{ key: { type: String, required: true }, size: { type: Number, required: true }, contentType: String },
	{ _id: false },
);

const songSchema = new mongoose.Schema<SongDoc>(
	{
		id: { type: String, required: true, unique: true },
		title: { type: String, required: true },
		artist: { type: String, default: "" },
		createdAt: { type: Number, default: () => Date.now() },
		lrc: { type: String, required: true },
		notes: { type: [noteSchema], default: undefined },
		notesVersion: Number,
		lyricsSource: { type: String, enum: LYRICS_SOURCES },
		language: { type: String, enum: SONG_LANGUAGES },
		cover: { type: String, enum: ["itunes", "uploaded", "none"] },
		videoType: { type: String, default: "" },
		videoName: { type: String, default: "" },
		storage: {
			video: storedSchema,
			bgm: storedSchema,
			vocals: storedSchema,
			cover: storedSchema,
		},
	},
	{
		versionKey: false,
		// Sent as a SongRecord: songs are identified by `id`, not Mongo's `_id`.
		toJSON: {
			transform: (_doc, ret: Record<string, unknown>) => {
				delete ret._id;
				// Which files have finished uploading.
				const storage = (ret.storage ?? {}) as Record<string, unknown>;
				ret.files = SONG_FILE_KINDS.filter((kind) => storage[kind]);
				delete ret.storage;
				// Songs from before languages were added.
				ret.language ??= guessLanguage(String(ret.lrc ?? ""));
				return ret;
			},
		},
	},
);

export const SongModel = mongoose.model<SongDoc>("Song", songSchema, "songs");
