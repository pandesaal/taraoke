// Whether the server answers. On Render's free plan it sleeps when idle and takes up to a minute to wake.
import { useEffect, useState } from "react";
import { SERVER_URL } from "./serverUrl";

export type ServerState = "checking" | "waking" | "awake";

// No answer by then: say it's waking up.
const SLOW_MS = 1500;
const REQUEST_TIMEOUT_MS = 3000;
const RETRY_MS = 3000;

async function isAwake() {
	try {
		const response = await fetch(`${SERVER_URL}/api/health`, {
			cache: "no-store",
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		return response.ok && ((await response.json()) as { ok?: boolean }).ok === true;
	} catch {
		return false;
	}
}

export function useServerAwake(): ServerState {
	const [state, setState] = useState<ServerState>("checking");
	useEffect(() => {
		let cancelled = false;
		let retry = 0;
		const slow = window.setTimeout(() => setState((s) => (s === "checking" ? "waking" : s)), SLOW_MS);
		const check = async () => {
			const awake = await isAwake();
			if (cancelled) return;
			if (awake) {
				window.clearTimeout(slow);
				setState("awake");
			} else {
				setState("waking");
				retry = window.setTimeout(() => void check(), RETRY_MS);
			}
		};
		void check();
		return () => {
			cancelled = true;
			window.clearTimeout(slow);
			window.clearTimeout(retry);
		};
	}, []);
	return state;
}
