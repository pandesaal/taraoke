// A song's album cover (found on iTunes by the server, see server/covers.ts),
// or a coloured music-note tile when it has none.
import { useState } from "react";
import { Music } from "lucide-react";
import { fileUrl } from "../songs/library";

// Tiles without a cover cycle through the brand colours, like the song list in the designs.
const TILE_COLORS = ["bg-magenta", "bg-sunny", "bg-flame"];

interface SongCoverProps {
	songId: string;
	/** Whether the server found a cover for this song. */
	hasCover: boolean;
	/** Size, rounding and so on. */
	className?: string;
	/** Picks the tile colour when there's no cover, e.g. the song's position in a list. */
	colorIndex?: number;
	iconSize?: number;
}

export function SongCover({ songId, hasCover, className = "", colorIndex = 0, iconSize = 26 }: SongCoverProps) {
	// The cover can be missing if the server hasn't finished saving it yet.
	const [failedFor, setFailedFor] = useState<string | null>(null);
	if (hasCover && failedFor !== songId) {
		return (
			<img
				src={fileUrl(songId, "cover")}
				alt=""
				loading="lazy"
				onError={() => setFailedFor(songId)}
				className={`shrink-0 object-cover ${className}`}
			/>
		);
	}
	return (
		<span
			aria-hidden
			className={`flex shrink-0 items-center justify-center text-ink/60 ${TILE_COLORS[colorIndex % TILE_COLORS.length]} ${className}`}>
			<Music size={iconSize} strokeWidth={2.5} />
		</span>
	);
}
