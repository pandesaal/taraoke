// Highlight clips, stored on the server (watching is free; downloading is Premium).

export interface HighlightClip {
	id: string;
	queueItemId: string;
	songTitle: string;
	partyName: string;
	/** Song time the clip covers. */
	startMs: number;
	endMs: number;
	kind: "preset" | "hype";
	/** Which try at the song (a restart records it again). */
	attempt: number;
	/** ISO date. */
	createdAt: string;
	/** Signed, expiring link to the video. */
	url: string;
	/** Signed, expiring download link (needs a Premium account). */
	downloadUrl: string;
}

/** Sent with highlight requests: the party session, as JSON. */
export const PARTY_SESSION_HEADER = "x-party-session";
