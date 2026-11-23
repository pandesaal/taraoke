// Host-stage diagnostics, on with ?debug in the URL (stays on until ?debug=off). Tracks lyric timing, frame gaps and media state.

export interface DebugEntry {
	/** performance.now() in ms. */
	at: number;
	kind: string;
	[field: string]: unknown;
}

const STORAGE_KEY = "taraoke.debug";

/** Whether debugging is on, and what to keep in storage (null clears it). */
export function readDebugFlag(search: string, stored: string | null): { on: boolean; store: string | null } {
	const value = new URLSearchParams(search).get("debug");
	if (value === "off") return { on: false, store: null };
	const on = value !== null || stored === "1";
	return { on, store: on ? "1" : null };
}

export function createDebugLog(limit = 5000, now: () => number = () => performance.now()) {
	let entries: DebugEntry[] = [];
	return {
		add(kind: string, data: Record<string, unknown> = {}) {
			entries.push({ at: Math.round(now()), kind, ...data });
			if (entries.length > limit) entries = entries.slice(-limit);
		},
		entries: (): readonly DebugEntry[] => entries,
		text: () => entries.map((entry) => JSON.stringify(entry)).join("\n"),
		clear() {
			entries = [];
		},
	};
}

function debugOn() {
	try {
		const flag = readDebugFlag(window.location.search, localStorage.getItem(STORAGE_KEY));
		if (flag.store) localStorage.setItem(STORAGE_KEY, flag.store);
		else localStorage.removeItem(STORAGE_KEY);
		return flag.on;
	} catch {
		return new URLSearchParams(window.location.search).has("debug");
	}
}

/** The log while debugging is on, else null (so every call site is a cheap no-op). */
export const stageDebug = typeof window !== "undefined" && debugOn() ? createDebugLog() : null;
