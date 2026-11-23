import { Loader2 } from "lucide-react";
import { useServerAwake } from "../lib/useServerAwake";

/** Shown only while the server is still waking up. */
export function ServerWakingBanner() {
	if (useServerAwake() !== "waking") return null;
	return (
		<p
			role="status"
			className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-ink-700 px-4 py-2 text-sm text-white/80">
			<Loader2 size={14} className="animate-spin" />
			Waking up the party server… this can take up to a minute.
		</p>
	);
}
