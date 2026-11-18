// The sign-in token, sent as a header: cookies don't reach a server on another site.
const KEY = "taraoke_session";

export function sessionToken(): string | null {
	try {
		return localStorage.getItem(KEY);
	} catch {
		return null;
	}
}

export function saveSessionToken(token: string | null) {
	try {
		if (token) localStorage.setItem(KEY, token);
		else localStorage.removeItem(KEY);
	} catch {
		// Private mode: the session cookie still works when the server is on this site.
	}
}

// Google sign-in returns with the token in the fragment: keep it, then tidy the address.
const fromGoogle = new URLSearchParams(location.hash.slice(1)).get("session");
if (fromGoogle) {
	saveSessionToken(fromGoogle);
	history.replaceState(history.state, "", location.pathname + location.search);
}

/** fetch, signed in. */
export function authFetch(url: string, init: RequestInit = {}) {
	const headers = new Headers(init.headers);
	const token = sessionToken();
	if (token) headers.set("Authorization", `Bearer ${token}`);
	return fetch(url, { credentials: "include", ...init, headers });
}
