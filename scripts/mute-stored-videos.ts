// One-off: removes the sound from stored song videos, and drops the stored file of audio uploads.
// Stop the server first (it remembers where files are) and start it again after. Safe to rerun.
// Usage: npm run mute-videos   (needs ffmpeg and ffprobe)
import "../server/env.ts";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import mongoose from "mongoose";
import { isAudioUpload } from "../shared/songs.ts";
import { SongModel } from "../server/songModel.ts";
import { deleteObject, getObject, objectSize, putObject, storageReady, type StoredObject } from "../server/storage.ts";

const run = promisify(execFile);
const CACHE_DIR = process.env.SONG_CACHE_DIR ?? path.join(tmpdir(), "taraoke-song-cache");

async function hasSound(file: string) {
	const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", file]);
	return stdout.trim() !== "";
}

async function forget(file: StoredObject) {
	await deleteObject(file.key);
	await rm(path.join(CACHE_DIR, file.key.replaceAll("/", "_")), { force: true });
}

async function main() {
	if (!storageReady()) throw new Error("Set S3_* in .env first.");
	console.log(`Bucket: ${process.env.S3_BUCKET}`);
	await mongoose.connect(process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017", { dbName: process.env.MONGODB_DB ?? "taraoke" });
	const work = await mkdtemp(path.join(tmpdir(), "taraoke-mute-"));
	let muted = 0;
	let dropped = 0;
	let missing = 0;
	try {
		for await (const song of SongModel.find({ "storage.video": { $exists: true } }, { id: 1, title: 1, videoType: 1, videoName: 1, storage: 1 })) {
			const video = song.storage!.video!;
			const label = `${song.title} (${song.id})`;
			// Wrong bucket for this database: changing the record would orphan the file.
			if ((await objectSize(video.key)) === null) {
				console.warn(`Skipped ${label}: its video isn't in bucket "${process.env.S3_BUCKET}"`);
				missing++;
				continue;
			}
			if (isAudioUpload(song.videoType, song.videoName)) {
				await SongModel.updateOne({ id: song.id }, { $unset: { "storage.video": 1 } });
				await forget(video);
				console.log(`Dropped the audio upload of ${label}`);
				dropped++;
				continue;
			}
			const ext = path.extname(song.videoName).toLowerCase() || ".mp4";
			const source = path.join(work, `source${ext}`);
			const output = path.join(work, `muted${ext}`);
			await pipeline(await getObject(video.key), createWriteStream(source));
			if (!(await hasSound(source))) {
				console.log(`Already muted: ${label}`);
				continue;
			}
			const fastStart = [".mp4", ".m4v", ".mov"].includes(ext) ? ["-movflags", "+faststart"] : [];
			await run("ffmpeg", ["-v", "error", "-y", "-i", source, "-map", "0:v:0", "-c", "copy", "-an", ...fastStart, output]);
			const key = `songs/${song.id}/video-${randomUUID()}`;
			const size = await putObject(key, createReadStream(output), video.contentType);
			await SongModel.updateOne({ id: song.id }, { $set: { "storage.video": { key, size, contentType: video.contentType } } });
			await forget(video);
			console.log(`Muted ${label}: ${(video.size / 1e6).toFixed(1)} MB → ${(size / 1e6).toFixed(1)} MB`);
			muted++;
		}
	} finally {
		await rm(work, { recursive: true, force: true });
		await mongoose.disconnect();
	}
	console.log(`Done: ${muted} muted, ${dropped} audio uploads dropped, ${missing} not in this bucket.`);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
