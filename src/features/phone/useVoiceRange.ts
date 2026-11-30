// The singer's vocal range: from their account when signed in, else saved on this device.
import { useCallback, useSyncExternalStore } from "react";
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

// One copy for every component, so the mic picks up a range the guide or audio page just saved.
let local = savedRange();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};
const getLocal = () => local;

function saveLocal(range: VoiceRange | null) {
	local = range;
	try {
		if (range) localStorage.setItem(STORAGE_KEY, JSON.stringify(range));
		else localStorage.removeItem(STORAGE_KEY);
	} catch {
		// Storage blocked: it lasts until the page closes.
	}
	listeners.forEach((listener) => listener());
}

export function useVoiceRange(): [VoiceRange | null, (range: VoiceRange | null) => void] {
	const { account, update } = useAccount();
	const saved = useSyncExternalStore(subscribe, getLocal);
	const setRange = useCallback(
		(range: VoiceRange | null) => {
			saveLocal(range);
			if (account) void update({ voiceRange: range }).catch((err) => console.error("Couldn't save the range:", err));
		},
		[account, update],
	);
	return [account?.voiceRange ?? saved, setRange];
}
