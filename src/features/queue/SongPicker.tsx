// Discover: search the songbook and add songs to the party queue.
import { useEffect, useState } from "react";
import { Check, ListPlus, Loader2, Music, Search } from "lucide-react";
import { textField } from "../../components/styles";
import { listSongs, type StoredSong } from "../../songs/library";
import { useQueue } from "./useQueue";

// Song thumbnails cycle through the brand colours, like the song list in the designs.
const THUMBNAIL_COLORS = ["bg-magenta", "bg-sunny", "bg-flame"];
// How long the tick shows after adding a song.
const ADDED_MS = 1500;

export function SongPicker({ compact = false }: { compact?: boolean }) {
	const queue = useQueue();
	const [songs, setSongs] = useState<StoredSong[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [query, setQuery] = useState("");
	const [added, setAdded] = useState<string | null>(null);

	useEffect(() => {
		listSongs().then(setSongs, (err) => setError(err instanceof Error ? err.message : String(err)));
	}, []);

	useEffect(() => {
		if (!added) return;
		const timer = window.setTimeout(() => setAdded(null), ADDED_MS);
		return () => window.clearTimeout(timer);
	}, [added]);

	const search = query.trim().toLowerCase();
	const shown = (songs ?? []).filter(
		(song) => !search || `${song.title} ${song.artist}`.toLowerCase().includes(search),
	);

	return (
		<div className="flex flex-col gap-6">
			<label className="relative w-full sm:max-w-sm">
				<Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink/50" />
				<input
					type="search"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Search songs, artists…"
					aria-label="Search songs"
					className={`${textField} pl-11`}
				/>
			</label>

			{error ? (
				<p className="text-pink">Couldn't load the songs: {error}</p>
			) : songs === null ? (
				<Loader2 size={28} className="animate-spin self-center text-white/50" />
			) : shown.length === 0 ? (
				<p className="text-white/50">{songs.length === 0 ? "No songs in the songbook yet." : `No songs match "${query}".`}</p>
			) : (
				<ul className={`grid gap-4 ${compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"}`}>
					{shown.map((song, i) => (
						<li key={song.id} className="flex items-center gap-4">
							<span
								aria-hidden
								className={`flex size-16 shrink-0 items-center justify-center rounded-lg text-ink/60 sm:size-20 ${
									THUMBNAIL_COLORS[i % THUMBNAIL_COLORS.length]
								}`}>
								<Music size={26} strokeWidth={2.5} />
							</span>
							<div className="min-w-0 flex-1">
								<p className="truncate text-lg font-medium">{song.title}</p>
								<p className="truncate text-sm text-white/60">{song.artist || "Unknown artist"}</p>
							</div>
							<button
								type="button"
								onClick={() => {
									queue.add(song);
									setAdded(song.id);
								}}
								aria-label={`Add ${song.title} to the queue`}
								title="Add to queue"
								className="cursor-pointer rounded-full p-2 text-orange transition hover:bg-orange/10">
								{added === song.id ? <Check size={24} strokeWidth={2.5} /> : <ListPlus size={24} strokeWidth={2.5} />}
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
