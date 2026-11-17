// Friends' live parties and invites, provided by <SocialProvider>.
import { createContext, useContext } from "react";
import type { SocialState } from "../../../shared/social";

export interface Social extends SocialState {
	/** Host only: invites these friends to the party. */
	invite(pin: string, userIds: string[]): Promise<void>;
	decline(pin: string): void;
}

export const SocialContext = createContext<Social | null>(null);

export function useSocial(): Social {
	const social = useContext(SocialContext);
	if (!social) throw new Error("useSocial must be used inside <SocialProvider>");
	return social;
}
