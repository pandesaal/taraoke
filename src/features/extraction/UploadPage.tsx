import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Play, RefreshCw, Save, Trash2, Upload } from "lucide-react";
import BackButton from "../../components/BackButton";
import { deleteSong, listSongs, saveSong, toPlayableSong, type StoredSong } from "../../songs/library";
import type { Song } from "../../songs/song";
import { KaraokeStage } from "../stage/KaraokeStage";
import { NOTES_VERSION } from "../scoring/referenceNotes";
import { ensureNotes, resyncLyrics } from "./savedSongs";
import { PIPELINE_STEPS, runPipeline, type StepId, type StepUpdate } from "./runPipeline";

type StepState = Partial<Record<StepId, StepUpdate>>;

function ProgressList({ steps }: { steps: StepState }) {
	return (
		<ol className="flex flex-col gap-3">
			{PIPELINE_STEPS.map(({ id, label }) => {
				const step = steps[id];
				const active = step?.status === "active";
				const done = step?.status === "done";
				const skipped = step?.status === "skipped";
				return (
					<li key={id} className={done || active ? "text-white" : "text-white/40"}>
						<div className="flex items-center gap-2">
							{done ? (
								<Check size={16} className="text-green-400" />
							) : active ? (
								<Loader2 size={16} className="animate-spin" />
							) : (
								<span className="inline-block size-4" />
							)}
							<span className="flex-1">{label}</span>
							{(active || done) && step.detail && (
								<span className="font-mono text-sm text-white/60">{step.detail}</span>
							)}
							{skipped && <span className="text-sm">Skipped</span>}
						</div>
						{active && (
							<div className="mt-1.5 ml-6 h-1.5 overflow-hidden rounded-full bg-white/10">
								{step.progress === null ? (
									<div className="h-full w-1/3 animate-pulse rounded-full bg-purple-500" />
								) : (
									<div
										className="h-full rounded-full bg-purple-500 transition-[width]"
										style={{ width: `${step.progress * 100}%` }}
									/>
								)}
							</div>
						)}
					</li>
				);
			})}
		</ol>
	);
}

function LyricsEditor({
	song,
	onSave,
	onPlay,
}: {
	song: StoredSong;
	onSave: (lrc: string) => void;
	onPlay: (lrc: string) => void;
}) {
	const [lrc, setLrc] = useState(song.lrc);
	const [resyncing, setResyncing] = useState(false);
	const [resyncMessage, setResyncMessage] = useState<string | null>(null);
	const changed = lrc !== song.lrc;

	// Fills the editor with freshly aligned lyrics, to review before saving.
	const resync = async () => {
		setResyncing(true);
		setResyncMessage(null);
		try {
			const aligned = await resyncLyrics(song);
			if (aligned) {
				setLrc(aligned);
				setResyncMessage("Re-synced. Check the timing with Play, then save.");
			} else {
				setResyncMessage("This song isn't on LRCLIB, so it can't be re-synced.");
			}
		} catch (err) {
			setResyncMessage(`Couldn't re-sync: ${err instanceof Error ? err.message : String(err)}`);
		} finally {
			setResyncing(false);
		}
	};

	return (
		<section className="flex flex-col gap-3 rounded-2xl border border-white/10 p-6">
			<div>
				<h2 className="text-xl font-medium">
					Review lyrics: {song.title} {song.artist && <span className="text-white/50">· {song.artist}</span>}
				</h2>
				<p className="mt-1 text-sm text-white/60">
					{song.lyricsSource === "lrclib"
						? "Lyrics are from LRCLIB, timed for the studio track and aligned line by line to your video. Check that the timing lines up."
						: "Lyrics were transcribed from the vocals and will have mistakes."}{" "}
					Each line is <code>[mm:ss.xx] text</code>; a line with only a time clears the screen.
				</p>
			</div>
			<textarea
				value={lrc}
				onChange={(event) => setLrc(event.target.value)}
				spellCheck={false}
				className="h-72 w-full resize-y rounded-lg border border-white/10 bg-zinc-950 p-3 font-mono text-sm text-white/90 focus:border-purple-500 focus:outline-none"
			/>
			<div className="flex flex-wrap gap-3">
				<button
					type="button"
					onClick={() => onSave(lrc)}
					disabled={!changed}
					className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/30 px-5 py-2 hover:border-white disabled:cursor-default disabled:opacity-40"
				>
					<Save size={18} />
					Save lyrics
				</button>
				<button
					type="button"
					onClick={() => onPlay(lrc)}
					className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-2 font-medium text-black hover:bg-white/90"
				>
					<Play size={18} />
					Play
				</button>
				{song.lyricsSource === "lrclib" && (
					<button
						type="button"
						onClick={() => void resync()}
						disabled={resyncing}
						className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/30 px-5 py-2 hover:border-white disabled:cursor-wait disabled:opacity-60"
					>
						<RefreshCw size={18} className={resyncing ? "animate-spin" : undefined} />
						{resyncing ? "Re-syncing…" : "Re-sync lyrics"}
					</button>
				)}
			</div>
			{resyncMessage && <p className="text-sm text-white/60">{resyncMessage}</p>}
		</section>
	);
}

/** Admin page: turns an uploaded music video into a karaoke-ready song. */
export function UploadPage() {
	const [file, setFile] = useState<File | null>(null);
	const [title, setTitle] = useState("");
	const [artist, setArtist] = useState("");
	const [running, setRunning] = useState(false);
	const [steps, setSteps] = useState<StepState>({});
	const [error, setError] = useState<string | null>(null);
	const [library, setLibrary] = useState<StoredSong[]>([]);
	const [reviewing, setReviewing] = useState<StoredSong | null>(null);
	const [playing, setPlaying] = useState<{ song: Song; release: () => void } | null>(null);
	const [preparing, setPreparing] = useState<string | null>(null);

	const refreshLibrary = useCallback(() => {
		listSongs().then(setLibrary, (err) => setError(`Couldn't load saved songs: ${err}`));
	}, []);

	useEffect(refreshLibrary, [refreshLibrary]);

	const process = async () => {
		if (!file) return;
		setRunning(true);
		setError(null);
		setSteps({});
		setReviewing(null);
		try {
			const info = { title: title.trim() || file.name.replace(/\.[^.]+$/, ""), artist: artist.trim() };
			const result = await runPipeline(file, info, (update) =>
				setSteps((previous) => ({ ...previous, [update.step]: update })),
			);
			const stored: StoredSong = {
				id: crypto.randomUUID(),
				...info,
				createdAt: Date.now(),
				video: file,
				...result,
				notesVersion: NOTES_VERSION,
			};
			await saveSong(stored);
			refreshLibrary();
			setReviewing(stored);
			setFile(null);
			setTitle("");
			setArtist("");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setRunning(false);
		}
	};

	const saveLyrics = async (song: StoredSong, lrc: string) => {
		const updated = { ...song, lrc };
		await saveSong(updated);
		setReviewing(updated);
		refreshLibrary();
	};

	const play = async (song: StoredSong, lrc = song.lrc) => {
		let ready = song;
		if (song.notesVersion !== NOTES_VERSION) {
			setPreparing(song.id);
			try {
				ready = await ensureNotes(song);
				refreshLibrary();
				if (reviewing?.id === song.id) setReviewing(ready);
			} catch (err) {
				// Still playable, just without a score.
				console.error("Couldn't find the song's notes:", err);
			} finally {
				setPreparing(null);
			}
		}
		setPlaying(toPlayableSong({ ...ready, lrc }));
	};

	const remove = async (song: StoredSong) => {
		if (!confirm(`Delete "${song.title}"?`)) return;
		await deleteSong(song.id);
		if (reviewing?.id === song.id) setReviewing(null);
		refreshLibrary();
	};

	if (playing) {
		return (
			<KaraokeStage
				song={playing.song}
				onExit={() => {
					playing.release();
					setPlaying(null);
				}}
			/>
		);
	}

	const exit = () => {
		if (running && !confirm("A song is still processing. Leave and lose the progress?")) return;
		window.location.href = "/";
	};

	return (
		<div className="relative min-h-svh">
			<BackButton onExit={exit} />
			{/* Top padding leaves room for the back button. */}
			<main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 pt-20 pb-10">
				<header>
					<h1 className="text-4xl font-medium tracking-tight">Add a song</h1>
					<p className="mt-1 text-white/60">
						Upload a music video. It's split into a backing track and vocals, and the lyrics are looked up
						online or transcribed from the vocals.
					</p>
				</header>

				{!crossOriginIsolated && (
					<p className="rounded-lg bg-amber-500/10 p-3 text-sm text-amber-300">
						This page isn't cross-origin isolated, so processing runs on a single thread and will be much slower.
					</p>
				)}

				<section className="flex flex-col gap-4 rounded-2xl border border-white/10 p-6">
					<label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-white/20 p-8 text-center hover:border-purple-500">
						<Upload size={28} className="text-white/60" />
						<span>{file ? file.name : "Choose a video or audio file"}</span>
						{file && <span className="text-sm text-white/50">{(file.size / 1e6).toFixed(1)} MB</span>}
						<input
							type="file"
							accept="video/*,audio/*"
							disabled={running}
							className="sr-only"
							onChange={(event) => {
								const chosen = event.target.files?.[0] ?? null;
								setFile(chosen);
								if (chosen && !title) setTitle(chosen.name.replace(/\.[^.]+$/, ""));
							}}
						/>
					</label>
					<div className="grid gap-3 sm:grid-cols-2">
						<input
							value={title}
							onChange={(event) => setTitle(event.target.value)}
							placeholder="Song title"
							disabled={running}
							className="rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 focus:border-purple-500 focus:outline-none"
						/>
						<input
							value={artist}
							onChange={(event) => setArtist(event.target.value)}
							placeholder="Artist"
							disabled={running}
							className="rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 focus:border-purple-500 focus:outline-none"
						/>
					</div>
					<button
						type="button"
						onClick={process}
						disabled={!file || running}
						className="inline-flex cursor-pointer items-center justify-center gap-2 self-start rounded-full bg-white px-6 py-2.5 font-medium text-black hover:bg-white/90 disabled:cursor-default disabled:opacity-40"
					>
						{running && <Loader2 size={18} className="animate-spin" />}
						{running ? "Processing…" : "Make it karaoke"}
					</button>
					{running && (
						<p className="text-sm text-white/50">
							This can take several minutes for a full song. Keep this tab open.
						</p>
					)}
					{(running || Object.keys(steps).length > 0) && <ProgressList steps={steps} />}
					{error && <p className="text-red-400">Error: {error}</p>}
				</section>

				{reviewing && (
					<LyricsEditor
						key={reviewing.id}
						song={reviewing}
						onSave={(lrc) => void saveLyrics(reviewing, lrc)}
						onPlay={(lrc) => void play(reviewing, lrc)}
					/>
				)}

				<section className="flex flex-col gap-3">
					<h2 className="text-xl font-medium">Saved songs</h2>
					{library.length === 0 ? (
						<p className="text-white/50">No songs yet.</p>
					) : (
						<ul className="divide-y divide-white/10 rounded-2xl border border-white/10">
							{library.map((song) => (
								<li key={song.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
									<div className="min-w-0 flex-1">
										<p className="truncate font-medium">{song.title}</p>
										<p className="truncate text-sm text-white/50">
											{song.artist || "Unknown artist"} · {new Date(song.createdAt).toLocaleString()}
										</p>
									</div>
									<button
										type="button"
										onClick={() => setReviewing(song)}
										className="cursor-pointer rounded-full border border-white/20 px-4 py-1.5 text-sm hover:border-white"
									>
										Edit lyrics
									</button>
									<button
										type="button"
										onClick={() => void play(song)}
										disabled={preparing !== null}
										aria-label={`Play ${song.title}`}
										title={preparing === song.id ? "Finding notes for scoring…" : undefined}
										className="cursor-pointer rounded-full bg-white p-2 text-black hover:bg-white/90 disabled:cursor-wait disabled:opacity-60"
									>
										{preparing === song.id ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
									</button>
									<button
										type="button"
										onClick={() => void remove(song)}
										aria-label={`Delete ${song.title}`}
										className="cursor-pointer rounded-full p-2 text-white/50 hover:text-red-400"
									>
										<Trash2 size={16} />
									</button>
								</li>
							))}
						</ul>
					)}
				</section>
			</main>
		</div>
	);
}
