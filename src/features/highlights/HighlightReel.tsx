// Plays highlight clips one after another, with a Download button (Premium).
import { useState } from "react";
import { useLocation } from "react-router";
import { ChevronLeft, ChevronRight, Download, Loader2 } from "lucide-react";
import { exportFiltered, FILTERS, saveBlob, type Filter } from "./filters";
import { fetchClip } from "./fetchClip";
import { CLIP_DAYS, type HighlightClip } from "../../../shared/highlights";
import { useAccount } from "../account/useAccount";
import { PremiumPopup } from "../lobby/ui";
import { premiumPath } from "./premiumPath";

/** "expires today", "expires in 3 days". */
function expiresIn(clip: HighlightClip) {
	const days = Math.ceil((Date.parse(clip.expiresAt) - Date.now()) / 86_400_000);
	return days <= 1 ? "expires today" : `expires in ${days} days`;
}

export const KEPT_NOTE = `Highlights are kept for ${CLIP_DAYS} days.`;

export function DownloadClip({ clip, filter, className = "" }: { clip: HighlightClip; filter: Filter; className?: string }) {
	const { account } = useAccount();
	const { pathname } = useLocation();
	const [paywall, setPaywall] = useState(false);
	const [progress, setProgress] = useState<number | null>(null);
	const style = `flex cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/20 disabled:cursor-wait ${className}`;
	if (account?.premium) {
		const original = filter.id === "original";
		const run = async () => {
			setProgress(0);
			try {
				const file = await fetchClip(clip.downloadUrl);
				if (original) {
					saveBlob(file, `tara-oke-highlight.${file.type.includes("mp4") ? "mp4" : "webm"}`);
					return;
				}
				const source = URL.createObjectURL(file);
				try {
					saveBlob(await exportFiltered(source, filter, clip.endMs - clip.startMs, setProgress), `tara-oke-highlight-${filter.id}.webm`);
				} finally {
					URL.revokeObjectURL(source);
				}
			} catch (err) {
				alert(err instanceof Error ? err.message : String(err));
			} finally {
				setProgress(null);
			}
		};
		const label = progress === null ? (original ? "Download" : `Download (${filter.label})`) : original ? "Downloading…" : `Applying ${filter.label}… ${Math.round(progress * 100)}%`;
		return (
			<button type="button" onClick={() => void run()} disabled={progress !== null} className={style}>
				{progress === null ? <Download size={14} /> : <Loader2 size={14} className="animate-spin" />}
				{label}
			</button>
		);
	}
	return (
		<>
			<button type="button" onClick={() => setPaywall(true)} className={style}>
				<Download size={14} /> Download
			</button>
			{paywall && (
				<PremiumPopup
					feature="Downloading highlights"
					note={account ? undefined : "Sign in, then go Premium to keep your highlights."}
					to={premiumPath(pathname)}
					onClose={() => setPaywall(false)}
				/>
			)}
		</>
	);
}

export function HighlightReel({
	clips,
	autoPlay = true,
	onFinished,
	className = "",
}: {
	clips: HighlightClip[];
	autoPlay?: boolean;
	/** After the last clip has played. */
	onFinished?: () => void;
	className?: string;
}) {
	const [index, setIndex] = useState(0);
	const [filter, setFilter] = useState<Filter>(FILTERS[0]);
	const clip = clips[Math.min(index, clips.length - 1)];
	if (!clip) return null;
	const at = clips.indexOf(clip);
	const step = (by: number) => setIndex(Math.max(0, Math.min(clips.length - 1, at + by)));

	return (
		<div className={`flex flex-col gap-2 ${className}`}>
			<video
				key={clip.id}
				src={clip.url}
				autoPlay={autoPlay}
				controls
				playsInline
				onEnded={() => (at < clips.length - 1 ? step(1) : onFinished?.())}
				style={{ filter: filter.css }}
				className="aspect-video w-full rounded-2xl bg-black object-cover"
			/>
			<div className="flex items-center gap-2 text-sm">
				<button type="button" onClick={() => step(-1)} disabled={at === 0} aria-label="Previous clip" className="cursor-pointer rounded-full p-1 disabled:opacity-30">
					<ChevronLeft size={18} />
				</button>
				<span className="flex-1 truncate text-white/70">
					{at + 1} / {clips.length} · {clip.songTitle} · {clip.kind === "hype" ? "🔥 Hype moment" : "Chorus"} · {expiresIn(clip)}
				</span>
				<button type="button" onClick={() => step(1)} disabled={at === clips.length - 1} aria-label="Next clip" className="cursor-pointer rounded-full p-1 disabled:opacity-30">
					<ChevronRight size={18} />
				</button>
				<DownloadClip clip={clip} filter={filter} />
			</div>
			<div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter">
				{FILTERS.map((option) => (
					<button
						key={option.id}
						type="button"
						onClick={() => setFilter(option)}
						aria-pressed={filter.id === option.id}
						className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
							filter.id === option.id ? "bg-magenta" : "bg-white/10 hover:bg-white/20"
						}`}>
						{option.label}
					</button>
				))}
			</div>
		</div>
	);
}
