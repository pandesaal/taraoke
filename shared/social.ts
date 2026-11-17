// Friends' live parties and party invites, sent over the "/social" socket namespace.
import type { PublicUser } from "./accounts.ts";

export interface LiveParty {
	pin: string;
	name: string;
	host: PublicUser;
	guests: number;
}

export interface PartyInvite {
	pin: string;
	name: string;
	from: PublicUser;
}

export interface SocialState {
	/** Parties your friends are hosting right now. */
	live: LiveParty[];
	/** Parties you've been invited to that are still running. */
	invites: PartyInvite[];
}

export interface SocialServerEvents {
	"social:state": (state: SocialState) => void;
}

export interface SocialClientEvents {
	"social:refresh": () => void;
	/** Host only: invites friends to the party with this PIN. */
	"social:invite": (options: { pin: string; userIds: string[] }, ack: (result: { ok: boolean; error?: string }) => void) => void;
	"social:decline": (pin: string) => void;
}
