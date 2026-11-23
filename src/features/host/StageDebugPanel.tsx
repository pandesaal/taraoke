// The debug log's corner panel on the host stage (?debug): counts, latest entries, copy and download.
import { useEffect, useState } from "react";
import type { createDebugLog, DebugEntry } from "./stageDebug";

const REFRESH_MS = 500;
const SHOWN = 6;

function summary(entry: DebugEntry) {
	const { at, kind, ...rest } = entry;
	return `${(at / 1000).toFixed(1)}s ${kind} ${JSON.stringify(rest)}`;
}

export function StageDebugPanel({ log }: { log: ReturnType<typeof createDebugLog> }) {
	const [entries, setEntries] = useState<readonly DebugEntry[]>([]);
	const [open, setOpen] = useState(true);
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		const timer = window.setInterval(() => setEntries([...log.entries()]), REFRESH_MS);
		// A hidden tab stops drawing, which would look like lyrics jumping.
		const onVisibility = () => log.add("visibility", { state: document.visibilityState });
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisibility);
		};
	}, [log]);

	const count = (kind: string) => entries.filter((e) => e.kind === kind).length;
	// Lines reached by a seek or skip are left out: their lateness isn't lag.
	const late = entries.flatMap((e) =>
		e.kind === "line" && !e.jump && typeof e.lateMs === "number" ? [Math.abs(e.lateMs)] : [],
	);
	const download = () => {
		const url = URL.createObjectURL(new Blob([log.text()], { type: "text/plain" }));
		const link = Object.assign(document.createElement("a"), { href: url, download: `stage-debug-${Date.now()}.txt` });
		link.click();
		URL.revokeObjectURL(url);
	};
	const copy = () =>
		void navigator.clipboard.writeText(log.text()).then(
			() => setCopied(true),
			() => setCopied(false),
		);
	const button = "cursor-pointer rounded bg-white/15 px-2 py-0.5 hover:bg-white/25";

	return (
		<div className="absolute top-2 left-2 z-50 max-w-[min(32rem,90vw)] rounded-lg bg-black/80 p-2 font-mono text-[11px] leading-snug text-white/90">
			<div className="flex flex-wrap items-center gap-2">
				<button type="button" onClick={() => setOpen(!open)} className={`${button} font-bold text-sunny`}>
					DEBUG {open ? "−" : "+"}
				</button>
				<span>
					lines {count("line")} · max late {late.length ? Math.max(...late) : 0}ms · gaps {count("gap")} · resyncs{" "}
					{count("resync")} · video seeks {count("videoSeek")} · waits{" "}
					{entries.filter((e) => e.kind === "media" && e.event === "waiting").length}
				</span>
			</div>
			{open && (
				<>
					<ol className="mt-1 flex flex-col gap-0.5">
						{entries.slice(-SHOWN).map((entry, i) => (
							<li key={i} className="truncate">
								{summary(entry)}
							</li>
						))}
					</ol>
					<div className="mt-1 flex gap-2">
						<button type="button" onClick={copy} className={button}>
							{copied ? "Copied" : "Copy log"}
						</button>
						<button type="button" onClick={download} className={button}>
							Download
						</button>
						<button type="button" onClick={() => log.clear()} className={button}>
							Clear
						</button>
					</div>
				</>
			)}
		</div>
	);
}
