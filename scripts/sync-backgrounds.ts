// Uploads the clips in src/assets/backgrounds/ (not in git) to the bucket, muted, and rewrites the index.
// Usage: npm run backgrounds   (needs ffmpeg and ffprobe; uses the bucket in .env)
import "../server/env.ts";
import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { BACKGROUNDS_INDEX_KEY, BACKGROUNDS_PREFIX, type BackgroundClip } from "../shared/backgrounds.ts";
import { deleteObject, getObject, putObject, storageReady } from "../server/storage.ts";

const run = promisify(execFile);
const FOLDER = fileURLToPath(new URL("../src/assets/backgrounds/", import.meta.url));
const VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;
// Shorter clips would loop too visibly.
const MIN_MS = 5000;
// Played as they are; anything else (HEVC, ProRes...) is re-encoded to H.264.
const PLAYABLE = new Set(["h264", "vp9", "av1"]);

const clipName = (file: string) =>
	`${path
		.parse(file)
		.name.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "") || "clip"}.mp4`;

async function probe(file: string) {
	const { stdout } = await run("ffprobe", [
		"-v", "error", "-select_streams", "v:0",
		"-show_entries", "stream=codec_name:format=duration", "-of", "json", file,
	]);
	const info = JSON.parse(stdout) as { streams?: { codec_name?: string }[]; format?: { duration?: string } };
	return { codec: info.streams?.[0]?.codec_name, durationMs: Math.round(Number(info.format?.duration ?? 0) * 1000) };
}

async function readIndex(): Promise<BackgroundClip[]> {
	try {
		const chunks: Buffer[] = [];
		for await (const chunk of await getObject(BACKGROUNDS_INDEX_KEY)) chunks.push(chunk as Buffer);
		return JSON.parse(Buffer.concat(chunks).toString("utf8")) as BackgroundClip[];
	} catch {
		return [];
	}
}

async function main() {
	if (!storageReady()) throw new Error("Set S3_* in .env first.");
	console.log(`Bucket: ${process.env.S3_BUCKET}`);
	const before = new Map((await readIndex()).map((clip) => [clip.name, clip]));
	const files = (await readdir(FOLDER)).filter((file) => VIDEO.test(file)).sort();
	const work = await mkdtemp(path.join(tmpdir(), "taraoke-bg-"));
	const index: BackgroundClip[] = [];
	const seen = new Map<string, string>();
	try {
		for (const file of files) {
			const name = clipName(file);
			if (seen.has(name)) {
				console.warn(`Skipped ${file}: same name as ${seen.get(name)} (${name})`);
				continue;
			}
			seen.set(name, file);
			const source = path.join(FOLDER, file);
			const sourceSize = (await stat(source)).size;
			const known = before.get(name);
			if (known?.sourceSize === sourceSize) {
				index.push(known);
				continue;
			}
			const { codec, durationMs } = await probe(source);
			if (!codec) {
				console.warn(`Skipped ${file}: no video in it`);
				continue;
			}
			if (durationMs < MIN_MS) {
				console.warn(`Skipped ${file}: shorter than ${MIN_MS / 1000}s`);
				continue;
			}
			const output = path.join(work, name);
			const video = PLAYABLE.has(codec) ? ["-c:v", "copy"] : ["-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p"];
			console.log(`${known ? "Updating" : "Adding"} ${name}${PLAYABLE.has(codec) ? "" : ` (re-encoding ${codec})`}...`);
			await run("ffmpeg", ["-v", "error", "-y", "-i", source, "-map", "0:v:0", ...video, "-an", "-movflags", "+faststart", output]);
			const size = await putObject(`${BACKGROUNDS_PREFIX}${name}`, createReadStream(output), "video/mp4");
			index.push({ name, durationMs: (await probe(output)).durationMs || durationMs, size, sourceSize });
		}

		const gone = [...before.keys()].filter((name) => !seen.has(name));
		let remove = false;
		if (gone.length > 0) {
			console.log(`\nNo longer in the folder:\n${gone.map((name) => `  ${name}`).join("\n")}`);
			if (process.stdin.isTTY) {
				const prompt = createInterface({ input: process.stdin, output: process.stdout });
				remove = /^y/i.test(await prompt.question("Delete them from the bucket? [y/N] "));
				prompt.close();
			}
			if (!remove) index.push(...gone.map((name) => before.get(name)!));
		}

		index.sort((a, b) => a.name.localeCompare(b.name));
		await putObject(BACKGROUNDS_INDEX_KEY, Buffer.from(JSON.stringify(index, null, "\t")), "application/json");
		// Only once the index no longer lists them.
		if (remove) for (const name of gone) await deleteObject(`${BACKGROUNDS_PREFIX}${name}`);
		const minutes = index.reduce((sum, clip) => sum + clip.durationMs, 0) / 60000;
		console.log(`\n${index.length} clips in the bucket (${minutes.toFixed(1)} min).`);
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
