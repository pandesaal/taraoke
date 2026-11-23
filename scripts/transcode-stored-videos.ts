// One-off: converts stored song videos to H.264 MP4, which every browser plays. Safe to rerun.
// Stop the server first (it remembers where files are) and start it again after.
// Usage: npm run transcode-videos [-- --dry-run]   (needs ffmpeg and ffprobe)
import "../server/env.ts";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import mongoose from "mongoose";
import { isAudioUpload } from "../shared/songs.ts";
import { videoEncodeArgs } from "../shared/videoArgs.ts";
import { SongModel } from "../server/songModel.ts";
import { deleteObject, getObject, objectSize, putObject, storageReady, type StoredObject } from "../server/storage.ts";

const run = promisify(execFile);
const CACHE_DIR = process.env.SONG_CACHE_DIR ?? path.join(tmpdir(), "taraoke-song-cache");
const dryRun = process.argv.includes("--dry-run");

const cachePath = (file: StoredObject) => path.join(CACHE_DIR, file.key.replaceAll("/", "_"));

async function codecOf(file: string) {
	const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", file]);
	return stdout.trim() || null;
}

/** The server's cached copy when it has one, else a fresh download. */
async function localCopy(video: StoredObject, work: string) {
	const cached = cachePath(video);
	if ((await stat(cached).catch(() => null))?.size === video.size) return cached;
	const source = path.join(work, "source");
	await pipeline(await getObject(video.key), createWriteStream(source));
	return source;
}

async function forget(file: StoredObject) {
	await deleteObject(file.key);
	await rm(cachePath(file), { force: true });
}

async function main() {
	if (!storageReady()) throw new Error("Set S3_* in .env first.");
	console.log(`Bucket: ${process.env.S3_BUCKET}${dryRun ? " (dry run: nothing changes)" : ""}`);
	await mongoose.connect(process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017", { dbName: process.env.MONGODB_DB ?? "taraoke" });
	const work = await mkdtemp(path.join(tmpdir(), "taraoke-transcode-"));
	let fine = 0;
	let converted = 0;
	let missing = 0;
	try {
		for await (const song of SongModel.find({ "storage.video": { $exists: true } }, { id: 1, title: 1, videoType: 1, videoName: 1, storage: 1 })) {
			const video = song.storage!.video!;
			const label = `${song.title} (${song.id})`;
			if (isAudioUpload(song.videoType, song.videoName)) continue;
			// Wrong bucket for this database: changing the record would orphan the file.
			if ((await objectSize(video.key)) === null) {
				console.warn(`Skipped ${label}: its video isn't in bucket "${process.env.S3_BUCKET}"`);
				missing++;
				continue;
			}
			const source = await localCopy(video, work);
			const codec = await codecOf(source);
			if (codec === "h264" && video.contentType === "video/mp4") {
				fine++;
				continue;
			}
			if (dryRun) {
				console.log(`Would convert ${label}: ${codec ?? "unknown codec"}, ${video.contentType}`);
				converted++;
				continue;
			}
			const output = path.join(work, "converted.mp4");
			await run("ffmpeg", ["-v", "error", "-y", "-i", source, ...videoEncodeArgs(codec), output]);
			const key = `songs/${song.id}/video-${randomUUID()}`;
			const size = await putObject(key, createReadStream(output), "video/mp4");
			await SongModel.updateOne({ id: song.id }, { $set: { "storage.video": { key, size, contentType: "video/mp4" } } });
			await forget(video);
			console.log(`Converted ${label}: ${codec ?? "unknown"} → h264, ${(video.size / 1e6).toFixed(1)} MB → ${(size / 1e6).toFixed(1)} MB`);
			converted++;
		}
	} finally {
		await rm(work, { recursive: true, force: true });
		await mongoose.disconnect();
	}
	console.log(`Done: ${converted} ${dryRun ? "to convert" : "converted"}, ${fine} already fine, ${missing} not in this bucket.`);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
