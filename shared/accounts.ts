// Accounts, shared by the client and the server. Optional: guests still join parties without one.

export interface Account {
	id: string;
	username: string;
	displayName: string;
	/** "upload" (a photo, served from the server), "preset:<key>", or null for a coloured initial. */
	avatar: string | null;
	/** Changes whenever the photo does, so browsers fetch the new one. */
	avatarVersion: number;
	/** Hides this account's scores from everyone else. */
	private: boolean;
	premium: boolean;
	/** Song ids. */
	favorites: string[];
}

/** A song an account sang in a party. */
export interface HistoryEntry {
	songId: string;
	title: string;
	artist: string;
	score: number;
	party: string;
	/** ISO date. */
	at: string;
}

export const USERNAME_PATTERN = /^[a-z0-9_.]{3,20}$/;
export const PASSWORD_MIN_LENGTH = 8;
export const DISPLAY_NAME_MAX_LENGTH = 24;
/** Uploaded photos are shrunk to this many pixels square before upload. */
export const AVATAR_SIZE = 256;
