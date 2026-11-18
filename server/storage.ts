// File bytes in an S3-compatible bucket (Cloudflare R2 in production).
import { pipeline, type Readable, Transform } from "node:stream";
import {
	DeleteObjectCommand,
	DeleteObjectsCommand,
	GetObjectCommand,
	HeadObjectCommand,
	ListObjectsV2Command,
	S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import type { RequestHandler } from "express";

const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
const BUCKET = S3_BUCKET ?? "";

const client =
	S3_ENDPOINT && S3_BUCKET && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY
		? new S3Client({
				endpoint: S3_ENDPOINT,
				region: process.env.S3_REGION ?? "auto",
				// R2 takes either style; local S3 servers only path-style.
				forcePathStyle: true,
				credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
			})
		: null;
if (!client) console.warn("[storage] S3_* isn't set; song files, clips and photos are unavailable.");

/** Where a stored file is, as saved in Mongo. */
export interface StoredObject {
	key: string;
	size: number;
	contentType: string;
}

export const storageReady = () => client !== null;

function s3() {
	if (!client) throw new Error("File storage isn't set up (S3_* in .env)");
	return client;
}

/** 503s when there's no bucket. */
export const requireStorage: RequestHandler = (_req, res, next) => {
	if (client) next();
	else res.status(503).json({ error: "File storage isn't available right now." });
};

/** Uploads a file and returns its size. A failed upload leaves nothing behind. */
export async function putObject(key: string, body: Buffer | NodeJS.ReadableStream, contentType: string) {
	let size = Buffer.isBuffer(body) ? body.length : 0;
	const counter = new Transform({
		transform(chunk: Buffer, _enc, done) {
			size += chunk.length;
			done(null, chunk);
		},
	});
	// pipeline passes a source error on, so the upload fails instead of hanging.
	const counted = Buffer.isBuffer(body) ? body : pipeline(body, counter, () => {});
	await new Upload({ client: s3(), params: { Bucket: BUCKET, Key: key, Body: counted, ContentType: contentType } }).done();
	return size;
}

/** The object's bytes, or just `start`–`end` (inclusive). */
export async function getObject(key: string, range?: { start: number; end: number }) {
	const { Body } = await s3().send(
		new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: range && `bytes=${range.start}-${range.end}` }),
	);
	if (!Body) throw new Error(`Empty body for ${key}`);
	return Body as Readable;
}

export async function objectSize(key: string) {
	try {
		return (await s3().send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }))).ContentLength ?? null;
	} catch {
		return null;
	}
}

/** Best effort: a failure is logged and the object is left behind. */
export async function deleteObject(key: string) {
	try {
		await s3().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
	} catch (err) {
		console.error(`[storage] Couldn't delete ${key}:`, err);
	}
}

/** Deletes everything under a prefix, e.g. "songs/<id>/". */
export async function deletePrefix(prefix: string) {
	let token: string | undefined;
	do {
		const page = await s3().send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }));
		const keys = (page.Contents ?? []).map(({ Key }) => ({ Key: Key! }));
		if (keys.length) await s3().send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: keys } }));
		token = page.NextContinuationToken;
	} while (token);
}
