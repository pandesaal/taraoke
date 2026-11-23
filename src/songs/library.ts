// The songbook: processed songs saved on the server and shared by everyone.
import { SERVER_URL } from "../lib/serverUrl";
import { hasCover, isAudioUpload, type SongFileKind, type SongRecord, type SongUpdate, type StoredFileKind } from "../../shared/songs";
import type { Song } from "./song";

export type StoredSong = SongRecord;

export interface NewSongFiles {
	/** What was uploaded: a music video, or just audio (e.g. an MP3). */
	upload: { type: string; name: string };
	/** The video to show, muted. None for audio uploads. */
	video?: Blob;
	bgm: Blob;
	vocals: Blob;
}

const API = `${SERVER_URL}/api/songs`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	let response: Response;
	try {
		response = await fetch(`${API}${path}`, init);
	} catch {
		throw new Error(`Can't reach the server at ${SERVER_URL || location.origin}. Is it running (npm run server)?`);
	}
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new Error(body?.error ?? `${response.status} ${response.statusText}`);
	}
	return (response.status === 204 ? undefined : await response.json()) as T;
}

const json = (method: string, body: unknown): RequestInit => ({
	method,
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(body),
});

export function fileUrl(id: string, kind: StoredFileKind) {
	return `${API}/${encodeURIComponent(id)}/files/${kind}`;
}

export async function fetchFile(id: string, kind: SongFileKind): Promise<Blob> {
	const response = await fetch(fileUrl(id, kind));
	if (!response.ok) throw new Error(`Couldn't download the song's ${kind} (${response.status})`);
	return response.blob();
}

export function listSongs(): Promise<StoredSong[]> {
	return request("");
}

export function getSong(id: string): Promise<StoredSong> {
	return request(`/${encodeURIComponent(id)}`);
}

export function updateSong(id: string, update: SongUpdate): Promise<StoredSong> {
	return request(`/${encodeURIComponent(id)}`, json("PATCH", update));
}

export function uploadCover(id: string, image: File): Promise<StoredSong> {
	return request(`/${encodeURIComponent(id)}/cover`, {
		method: "PUT",
		headers: { "Content-Type": image.type },
		body: image,
	});
}

export function deleteSong(id: string): Promise<void> {
	return request(`/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Uploads one file, reporting progress (0 to 1) as it goes. fetch() can't report upload progress. */
function uploadFile(id: string, kind: SongFileKind, file: Blob, onProgress: (loaded: number) => void) {
	return new Promise<void>((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		xhr.open("PUT", fileUrl(id, kind));
		xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
		xhr.upload.onprogress = (event) => onProgress(event.loaded);
		xhr.onload = () =>
			xhr.status < 300 ? resolve() : reject(new Error(`Couldn't upload the ${kind} (${xhr.status})`));
		xhr.onerror = () => reject(new Error(`Couldn't upload the ${kind}: the server didn't respond`));
		xhr.send(file);
	});
}

/** Saves a new song and its files. `onProgress` gets 0 to 1 across all the uploads. */
export async function addSong(
	song: Omit<StoredSong, "files" | "videoType" | "videoName">,
	files: NewSongFiles,
	onProgress: (progress: number) => void = () => {},
): Promise<StoredSong> {
	const { type: videoType, name: videoName } = files.upload;
	await request("", json("POST", { ...song, videoType, videoName }));
	// Vocals last: the song is listed once they're in.
	const uploads = (["video", "bgm", "vocals"] as const).flatMap((kind) => {
		const file = files[kind];
		return file ? [{ kind, file }] : [];
	});
	const total = uploads.reduce((sum, { file }) => sum + file.size, 0) || 1;
	let done = 0;
	try {
		for (const { kind, file } of uploads) {
			await uploadFile(song.id, kind, file, (loaded) => onProgress((done + loaded) / total));
			done += file.size;
		}
	} catch (err) {
		// Don't leave a half-uploaded song behind.
		await deleteSong(song.id).catch(() => {});
		throw err;
	}
	return { ...song, videoType, videoName, files: uploads.map(({ kind }) => kind) };
}

export function toPlayableSong(stored: StoredSong): Song {
	// Audio uploads get background clips instead (see SongBackground).
	const audioOnly = isAudioUpload(stored.videoType, stored.videoName);
	return {
		id: stored.id,
		title: stored.title,
		artist: stored.artist,
		videoSrc: audioOnly ? undefined : fileUrl(stored.id, "video"),
		background: audioOnly,
		coverSrc: hasCover(stored) ? fileUrl(stored.id, "cover") : undefined,
		bgmSrc: fileUrl(stored.id, "bgm"),
		lrc: stored.lrc,
		notes: stored.notes,
	};
}
