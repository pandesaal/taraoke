// What this device is for (picked on the start screen) and its party session,
// remembered in the browser. Storage can be unavailable (private mode), so every
// access is guarded and the app still works, just without remembering.
import type { Session } from "../../shared/events";

export type DeviceRole = "host" | "mic" | "solo";

const ROLE_KEY = "taraoke.role";
const SESSION_KEY = "taraoke.session";
const NAME_KEY = "taraoke.name";

function read(key: string) {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// Not remembered; nothing else depends on it.
	}
}

export function savedRole(): DeviceRole | null {
	const role = read(ROLE_KEY);
	return role === "host" || role === "mic" || role === "solo" ? role : null;
}

export function saveRole(role: DeviceRole | null) {
	write(ROLE_KEY, role);
}

export function savedSession(): Session | null {
	try {
		const session = JSON.parse(read(SESSION_KEY) ?? "null");
		return session?.pin && session?.playerId && session?.token ? session : null;
	} catch {
		return null;
	}
}

export function saveSession(session: Session | null) {
	write(SESSION_KEY, session && JSON.stringify(session));
}

export function savedName() {
	return read(NAME_KEY) ?? "";
}

export function saveName(name: string) {
	write(NAME_KEY, name);
}

/**
 * Whether this device can be the Host Display: anything but a phone. Browsers
 * can't tell device types apart reliably, so phones are taken to be narrow
 * screens with touch only. Tablets and TV browsers still qualify, and
 * `?role=host` in the URL forces it.
 */
export function canHost() {
	if (new URLSearchParams(location.search).get("role") === "host") return true;
	const touchOnly = matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
	const narrow = Math.min(screen.width, screen.height) < 600;
	return !(touchOnly && narrow);
}

/** The address phones open to join, encoded in the QR code. */
export function joinUrl(pin: string) {
	const base = import.meta.env.VITE_PUBLIC_URL ?? location.origin;
	return `${base.replace(/\/$/, "")}/join/${pin}`;
}

/** True when the join link only works on this computer, so phones can't use the QR code. */
export function isLocalOnlyOrigin() {
	if (import.meta.env.VITE_PUBLIC_URL) return false;
	return ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
}
