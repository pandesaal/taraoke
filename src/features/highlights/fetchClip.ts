import { authFetch } from "../../lib/session";

/** A clip's file, fetched signed in: a plain link to the server carries no sign-in and can't save across sites. */
export async function fetchClip(url: string): Promise<Blob> {
	const response = await authFetch(url);
	if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `Couldn't download the clip (${response.status})`);
	return response.blob();
}
