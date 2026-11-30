// The singer's vocal range: from their account when signed in, else saved on this device.
import { useCallback, useState } from "react";
import { parseVoiceRange, type VoiceRange } from "../../../shared/voice";
import { useAccount } from "../account/useAccount";

const STORAGE_KEY = "taraoke.voiceRange";

function savedRange(): VoiceRange | null {
	try {
		return parseVoiceRange(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
	} catch {
		return null;
	}
}

export function useVoiceRange(): [VoiceRange | null, (range: VoiceRange | null) => void] {
	const { account, update } = useAccount();
	const [local, setLocal] = useState(savedRange);
	const setRange = useCallback(
		(range: VoiceRange | null) => {
			setLocal(range);
			try {
				if (range) localStorage.setItem(STORAGE_KEY, JSON.stringify(range));
				else localStorage.removeItem(STORAGE_KEY);
			} catch {
				// Storage blocked: it lasts until the page closes.
			}
			if (account) void update({ voiceRange: range }).catch((err) => console.error("Couldn't save the range:", err));
		},
		[account, update],
	);
	return [account?.voiceRange ?? local, setRange];
}
