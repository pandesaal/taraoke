import { useCallback, useEffect, useState } from "react";
import type { LyricsSource } from "../../../shared/songs";
import { Link } from "react-router";
import { ListMusic, ListPlus, Loader2, Music, Play, Search, Trash2, Upload } from "lucide-react";
import { SongCover } from "../../components/SongCover";
import { brandIconButton, panel, primaryButton, secondaryButton, textField } from "../../components/styles";
import { listBrowserSongs, moveToServer, type BrowserSong } from "../../songs/browserSongs";
import { demoSongs, isDemoSong } from "../../songs/demoSongs";
import { deleteSong, listSongs, updateSong, type StoredSong } from "../../songs/library";
import { KaraokeStage } from "../stage/KaraokeStage";
import { LyricsEditor } from "./LyricsEditor";
import { FavoriteButton } from "../account/FavoriteButton";
import { useSongPlayer } from "./useSongPlayer";
import { CAN_EDIT_SONGS } from "../../lib/songAdmin";

/** Offers to move songs saved in this browser by older versions of the app into the songbook. */
function BrowserSongsNotice({ onMoved }: { onMoved: () => void }) {
	const [songs, setSongs] = useState<BrowserSong[]>([]);
	const [moving, setMoving] = useState<{ index: number; progress: number } | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		listBrowserSongs().then(setSongs, () => {});
	}, []);

	if (songs.length === 0) return null;

	const moveAll = async () => {
		setError(null);
		const left = [...songs];
		try {
			for (let index = 0; left.length > 0; index++) {
				setMoving({ index, progress: 0 });
				await moveToServer(left[0], (progress) => setMoving({ index, progress }));
				left.shift();
				setSongs([...left]);
				onMoved();
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setMoving(null);
		}
	};

	return (
		<div className={`${panel} flex flex-wrap items-center gap-4 p-5`}>
			<div className="min-w-0 flex-1">
				<p className="font-semibold">
					{songs.length} {songs.length === 1 ? "song is" : "songs are"} saved only in this browser
				</p>
				<p className="text-sm text-white/55">
					{moving
						? `Uploading "${songs[0]?.title}"… ${Math.round(moving.progress * 100)}%`
						: "Move them to the songbook so they're kept on the server."}
				</p>
				{error && <p className="mt-1 text-sm text-pink">Error: {error}</p>}
			</div>
			<button
				type="button"
				onClick={() => void moveAll()}
				disabled={moving !== null}
				className={secondaryButton}>
				{moving ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
				{moving ? "Moving…" : "Move to songbook"}
			</button>
		</div>
	);
}

/** Every song that's been added, to search, sing, fix the lyrics of, or delete. */
export function SongbookPage() {
	const [library, setLibrary] = useState<StoredSong[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [editing, setEditing] = useState<StoredSong | null>(null);
	const [query, setQuery] = useState("");

	const refreshLibrary = useCallback(() => {
		listSongs().then(
			(songs) => {
				setLibrary([...demoSongs, ...songs]);
				setError(null);
			},
			(err) => setError(`Couldn't load the songbook: ${err instanceof Error ? err.message : err}`),
		);
	}, []);

	useEffect(refreshLibrary, [refreshLibrary]);

	const replaceSong = (song: StoredSong) => {
		setLibrary((songs) => songs?.map((s) => (s.id === song.id ? song : s)) ?? null);
		setEditing((current) => (current?.id === song.id ? song : current));
	};

	const { playing, preparing, play, stop } = useSongPlayer(replaceSong);

	const saveLyrics = async (song: StoredSong, lrc: string, lyricsSource?: LyricsSource) => {
		try {
			replaceSong(await updateSong(song.id, { lrc, lyricsSource }));
		} catch (err) {
			alert(`Couldn't save the lyrics: ${err instanceof Error ? err.message : err}`);
		}
	};

	const remove = async (song: StoredSong) => {
		if (!confirm(`Delete "${song.title}"?`)) return;
		try {
			await deleteSong(song.id);
			if (editing?.id === song.id) setEditing(null);
			refreshLibrary();
		} catch (err) {
			alert(`Couldn't delete the song: ${err instanceof Error ? err.message : err}`);
		}
	};

	const songs = library ?? [];
	const search = query.trim().toLowerCase();
	const shown = search
		? songs.filter((song) => `${song.title} ${song.artist}`.toLowerCase().includes(search))
		: songs;

	return (
		<main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:py-14">
			<header className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<h1 className="text-5xl md:text-6xl">Songbook</h1>
				</div>
				<label className="relative w-full sm:w-72">
					<Search
						size={18}
						className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink/50"
					/>
					<input
						type="search"
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Search songs, artists…"
						aria-label="Search songs"
						className={`${textField} pl-11`}
					/>
				</label>
			</header>

			<BrowserSongsNotice onMoved={refreshLibrary} />

			{error ? (
				<div className={`${panel} flex flex-col items-center gap-3 p-10 text-center`}>
					<p className="text-pink">{error}</p>
					<button type="button" onClick={refreshLibrary} className={secondaryButton}>
						Try again
					</button>
				</div>
			) : library === null ? (
				<div className="flex justify-center p-10 text-white/50">
					<Loader2 size={28} className="animate-spin" />
				</div>
			) : songs.length === 0 ? (
				<div
					className={`${panel} flex flex-col items-center gap-4 p-10 text-center text-white/50`}>
					<Music size={32} className="text-orange" />
					No songs yet.
					{CAN_EDIT_SONGS && (
						<Link to="/solo/upload" className={primaryButton}>
							<ListPlus size={18} />
							Add a song
						</Link>
					)}
				</div>
			) : shown.length === 0 ? (
				<p className="px-2 text-white/50">No songs match "{query}".</p>
			) : (
				<ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
					{shown.map((song) => (
						<li
							key={song.id}
							className={`${panel} flex items-center gap-3 p-3 pr-3 transition sm:gap-4 sm:pr-4 hover:bg-ink-700 ${
								editing?.id === song.id ? "ring-2 ring-magenta" : ""
							}`}>
							<SongCover
								songId={song.id}
								hasCover={song.cover === "itunes"}
								colorIndex={songs.indexOf(song)}
								className="size-12 rounded-2xl sm:size-16"
							/>
							<div className="min-w-0 flex-1">
								<p className="truncate text-xl font-semibold">{song.title}</p>
								<p className="truncate text-white/50">
									{song.artist || "Unknown artist"} ·{" "}
									{new Date(song.createdAt).toLocaleDateString()}
								</p>
							</div>
							{!isDemoSong(song) && <FavoriteButton songId={song.id} title={song.title} />}
							{CAN_EDIT_SONGS && (
								<button
									type="button"
									onClick={() => !isDemoSong(song) && setEditing(song)}
									aria-label={`Edit lyrics of ${song.title}`}
									title="Edit lyrics"
									className="cursor-pointer rounded-full p-2 text-orange transition hover:bg-orange/10">
									<ListMusic size={22} strokeWidth={2.5} />
								</button>
							)}
							<button
								type="button"
								onClick={() => {
									if (isDemoSong(song)) return;
									// Singing from the list is done with editing; the editor's own Play keeps it open.
									setEditing(null);
									void play(song);
								}}
								disabled={preparing !== null}
								aria-label={`Play ${song.title}`}
								title={preparing === song.id ? "Finding notes for scoring…" : "Sing it"}
								className={`${brandIconButton} size-11 disabled:cursor-wait`}>
								{preparing === song.id ? (
									<Loader2 size={20} className="animate-spin" />
								) : (
									<Play size={20} fill="currentColor" className="translate-x-px" />
								)}
							</button>
							{CAN_EDIT_SONGS && (
								<button
									type="button"
									onClick={() => !isDemoSong(song) && void remove(song)}
									aria-label={`Delete ${song.title}`}
									title="Delete"
									className="cursor-pointer rounded-full p-1.5 text-white/40 transition hover:text-pink sm:p-2">
									<Trash2 size={18} />
								</button>
							)}
						</li>
					))}
				</ul>
			)}

			{editing && (
				<LyricsEditor
					key={editing.id}
					song={editing}
					onSave={(lrc, source) => void saveLyrics(editing, lrc, source)}
					onPlay={(lrc) => void play(editing, lrc)}
				/>
			)}

			{/* Over the page rather than instead of it, so the page is as it was after the song. */}
			{playing && <KaraokeStage song={playing} onExit={stop} />}
		</main>
	);
}
