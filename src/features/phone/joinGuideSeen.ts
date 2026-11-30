// Whether this device has been through the join guide.
const SEEN_KEY = "taraoke.joinGuideSeen";

export function joinGuideSeen() {
	try {
		return localStorage.getItem(SEEN_KEY) === "1";
	} catch {
		return false;
	}
}

export function markJoinGuideSeen() {
	try {
		localStorage.setItem(SEEN_KEY, "1");
	} catch {
		// Storage blocked: it shows again next join.
	}
}
