// The whole party's highlights so far, for everyone in it.
import { Camera } from "lucide-react";
import { HighlightReel } from "./HighlightReel";
import { usePartyClips } from "./highlightsApi";

export function PartyHighlightsPage() {
	const clips = usePartyClips();
	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
			<h1 className="text-5xl">Highlights</h1>
			{clips.length === 0 ? (
				<p className="flex items-center gap-2 text-white/60">
					<Camera size={18} /> No highlights yet. Turn on Record Highlights in Party Settings and sing a chorus!
				</p>
			) : (
				<HighlightReel clips={clips} autoPlay={false} />
			)}
			<p className="text-sm text-white/50">
				Highlights stay on the server. Signed-in singers can watch them on their profile after the party.
			</p>
		</main>
	);
}
