// Accounts, shared by the client and the server. Optional: guests still join parties without one.
import type { VoiceRange } from "./voice.ts";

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
	/** Short code (and QR) others can use to send a friend request. */
	friendCode: string;
	/** From the range check, or null before it's done. */
	voiceRange: VoiceRange | null;
}

/** What anyone can see of an account. */
export type PublicUser = Pick<Account, "id" | "username" | "displayName" | "avatar" | "avatarVersion">;

/** How another account relates to you. */
export type Relation = "self" | "friend" | "incoming" | "outgoing" | "none";

export interface FriendsList {
	friends: PublicUser[];
	/** Requests waiting for your answer. */
	incoming: PublicUser[];
	/** Requests you sent. */
	outgoing: PublicUser[];
}

export interface PublicProfile {
	user: PublicUser;
	relation: Relation;
	friendsCount: number;
	favorites: string[];
	/** Friends (and you) only; null otherwise. Scores are 0 and hidden when the account is private. */
	recent: HistoryEntry[] | null;
	scoresHidden: boolean;
}

/** A named set of your friends, for hosting them all at once. */
export interface FriendGroup {
	id: string;
	name: string;
	members: PublicUser[];
}

export const GROUP_NAME_MAX_LENGTH = 24;
/** Groups a free account can have; Premium has no limit. */
export const FREE_GROUPS = 1;

export const FRIEND_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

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
