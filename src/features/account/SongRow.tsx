import type { ReactNode } from "react";
import { SongCover } from "../../components/SongCover";

/** A song in a profile list, with anything extra (like a score) on the right. */
export function SongRow({
	song,
	hasCover,
	index,
	children,
}: {
	song: { songId: string; title: string; artist: string };
	hasCover: boolean;
	index: number;
	children?: ReactNode;
}) {
	return (
		<li className="flex items-center gap-3 rounded-xl p-2">
			<SongCover songId={song.songId} hasCover={hasCover} colorIndex={index} iconSize={18} className="size-11 rounded-lg" />
			<div className="min-w-0 flex-1">
				<p className="truncate">{song.title}</p>
				<p className="truncate text-sm text-white/50">{song.artist || "Unknown artist"}</p>
			</div>
			{children}
		</li>
	);
}
