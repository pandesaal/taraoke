import { useEffect, useState } from "react";
import type { Session } from "../../../shared/events";
import { PARTY_SESSION_HEADER, type HighlightClip } from "../../../shared/highlights";
import { SERVER_URL } from "../../lib/serverUrl";
import { authFetch } from "../../lib/session";
import { useLobby } from "../lobby/useLobby";

const API = `${SERVER_URL}/api/highlights`;

/** Links from the server are paths; this makes them work with a separate server address. */
const absolute = (clip: HighlightClip): HighlightClip => ({
	...clip,
	url: SERVER_URL + clip.url,
	downloadUrl: SERVER_URL + clip.downloadUrl,
});

export async function uploadClip(
	session: Session,
	clip: { queueItemId: string; songTitle: string; startMs: number; endMs: number; kind: string; attempt: number },
	video: Blob,
) {
	const query = new URLSearchParams({
		...clip,
		startMs: String(Math.round(clip.startMs)),
		endMs: String(Math.round(clip.endMs)),
		attempt: String(clip.attempt),
	});
	const response = await fetch(`${API}?${query}`, {
		method: "POST",
		headers: { "Content-Type": video.type || "video/webm", [PARTY_SESSION_HEADER]: JSON.stringify(session) },
		body: video,
	});
	if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `Upload failed (${response.status})`);
}

async function list(path: string, init?: RequestInit) {
	const response = await authFetch(`${API}${path}`, init);
	if (!response.ok) throw new Error(`Couldn't load highlights (${response.status})`);
	return ((await response.json()).clips as HighlightClip[]).map(absolute);
}

export const myClips = () => list("/mine");

/** This party's clips, fetched again whenever the host uploads one. */
export function usePartyClips(): HighlightClip[] {
	const { room, session } = useLobby();
	const [clips, setClips] = useState<{ pin: string; list: HighlightClip[] } | null>(null);
	const pin = room?.pin;
	const count = room?.clipCount ?? 0;
	const sessionJson = session ? JSON.stringify(session) : null;

	useEffect(() => {
		if (!pin || !sessionJson || count === 0) return;
		list("/party", { headers: { [PARTY_SESSION_HEADER]: sessionJson } }).then(
			(found) => setClips({ pin, list: found }),
			() => {},
		);
	}, [pin, sessionJson, count]);

	return clips && clips.pin === pin ? clips.list : [];
}
