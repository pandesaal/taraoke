// The songbook: processed songs saved on the server and shared by everyone.
import { SERVER_URL } from "../lib/serverUrl";
import type { SongFileKind, SongRecord, SongUpdate, StoredFileKind } from "../../shared/songs";
import { backgroundFor } from "./backgrounds";
import type { Song } from "./song";

export type StoredSong = SongRecord;

export interface NewSongFiles {
	/** The uploaded file: a music video, or just audio (e.g. an MP3). */
	video: Blob;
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
	const videoName = files.video instanceof File ? files.video.name : "";
	await request("", json("POST", { ...song, videoType: files.video.type, videoName }));
	const kinds = ["video", "bgm", "vocals"] as const;
	const total = kinds.reduce((sum, kind) => sum + files[kind].size, 0) || 1;
	let done = 0;
	try {
		for (const kind of kinds) {
			await uploadFile(song.id, kind, files[kind], (loaded) => onProgress((done + loaded) / total));
			done += files[kind].size;
		}
	} catch (err) {
		// Don't leave a half-uploaded song behind.
		await deleteSong(song.id).catch(() => {});
		throw err;
	}
	return { ...song, videoType: files.video.type, videoName, files: [...kinds] };
}

/** Whether the uploaded file is audio only, with no picture to show. */
function isAudioOnly(song: StoredSong) {
	if (song.videoType) return song.videoType.startsWith("audio/");
	return /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus)$/i.test(song.videoName);
}

export function toPlayableSong(stored: StoredSong): Song {
	const audioOnly = isAudioOnly(stored);
	return {
		id: stored.id,
		title: stored.title,
		artist: stored.artist,
		// Audio uploads get a looping background video instead (see backgrounds.ts).
		videoSrc: audioOnly ? backgroundFor(stored.id) : fileUrl(stored.id, "video"),
		videoLoops: audioOnly,
		bgmSrc: fileUrl(stored.id, "bgm"),
		lrc: stored.lrc,
		notes: stored.notes,
	};
}
