// Plays highlight clips one after another, with a Download button (Premium).
import { useState } from "react";
import { useLocation } from "react-router";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import type { HighlightClip } from "../../../shared/highlights";
import { useAccount } from "../account/useAccount";
import { PremiumPopup } from "../lobby/ui";
import { premiumPath } from "./premiumPath";

export function DownloadClip({ clip, className = "" }: { clip: HighlightClip; className?: string }) {
	const { account } = useAccount();
	const { pathname } = useLocation();
	const [paywall, setPaywall] = useState(false);
	const style = `flex cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/20 ${className}`;
	if (account?.premium)
		return (
			<a href={clip.downloadUrl} download className={style}>
				<Download size={14} /> Download
			</a>
		);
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
				className="aspect-video w-full rounded-2xl bg-black object-cover"
			/>
			<div className="flex items-center gap-2 text-sm">
				<button type="button" onClick={() => step(-1)} disabled={at === 0} aria-label="Previous clip" className="cursor-pointer rounded-full p-1 disabled:opacity-30">
					<ChevronLeft size={18} />
				</button>
				<span className="flex-1 truncate text-white/70">
					{at + 1} / {clips.length} · {clip.songTitle}
				</span>
				<button type="button" onClick={() => step(1)} disabled={at === clips.length - 1} aria-label="Next clip" className="cursor-pointer rounded-full p-1 disabled:opacity-30">
					<ChevronRight size={18} />
				</button>
				<DownloadClip clip={clip} />
			</div>
		</div>
	);
}
