// Songs saved in this browser's IndexedDB by earlier versions of the app, before the songbook moved to the server.
import { createStore, del, entries } from "idb-keyval";
import { isAudioUpload } from "../../shared/songs";
import { addSong, type StoredSong } from "./library";

export interface BrowserSong extends Omit<StoredSong, "files" | "videoType" | "videoName"> {
	video: Blob;
	bgm: Blob;
	vocals: Blob;
}

const store = createStore("taraoke", "songs");

export async function listBrowserSongs(): Promise<BrowserSong[]> {
	const all = await entries<string, BrowserSong>(store);
	return all.map(([, song]) => song);
}

/** Uploads the song to the server's songbook, then removes it from this browser. */
export async function moveToServer(song: BrowserSong, onProgress?: (progress: number) => void) {
	const { video, bgm, vocals, ...details } = song;
	const upload = { type: video.type, name: video instanceof File ? video.name : "" };
	const audioOnly = isAudioUpload(upload.type, upload.name);
	const saved = await addSong(details, { upload, video: audioOnly ? undefined : video, bgm, vocals }, onProgress);
	await del(song.id, store);
	return saved;
}
