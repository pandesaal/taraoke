import { useEffect, useState } from "react";
import { guessLanguage } from "../../../shared/language";
import type { SongUpdate } from "../../../shared/songs";
import { Link, useBlocker } from "react-router";
import { BookOpen, Check, FileVideo, Loader2, Upload } from "lucide-react";
import { panel, primaryButton, secondaryButton, textField } from "../../components/styles";
import { addSong, updateSong, type StoredSong } from "../../songs/library";
import { KaraokeStage } from "../stage/KaraokeStage";
import { NOTES_VERSION } from "../scoring/referenceNotes";
import { LyricsEditor } from "../songbook/LyricsEditor";
import { useSongPlayer } from "../songbook/useSongPlayer";
import type { LyricsChanges } from "./matchLyrics";
import { PIPELINE_STEPS, runPipeline, type StepId, type StepUpdate } from "./runPipeline";

// The pipeline's steps, then uploading the result to the songbook.
const STEPS = [...PIPELINE_STEPS, { id: "save", label: "Saving to the songbook" }] as const;
type UploadStepId = StepId | "save";
type UploadStepUpdate = Omit<StepUpdate, "step"> & { step: UploadStepId };

type StepState = Partial<Record<UploadStepId, UploadStepUpdate>>;

function ProgressList({ steps }: { steps: StepState }) {
	return (
		<ol className="flex flex-col gap-3.5">
			{STEPS.map(({ id, label }) => {
				const step = steps[id];
				const active = step?.status === "active";
				const done = step?.status === "done";
				const skipped = step?.status === "skipped";
				return (
					<li key={id} className={done || active ? "text-white" : "text-white/40"}>
						<div className="flex items-center gap-3">
							{done ? (
								<span className="flex size-5 items-center justify-center rounded-full bg-magenta">
									<Check size={13} strokeWidth={3} />
								</span>
							) : active ? (
								<Loader2 size={20} className="animate-spin text-orange" />
							) : (
								<span className="inline-block size-5 rounded-full border-2 border-white/15" />
							)}
							<span className="flex-1">{label}</span>
							{(active || done) && step.detail && (
								<span className="text-sm text-white/55 tabular-nums">{step.detail}</span>
							)}
							{skipped && <span className="text-sm">Skipped</span>}
						</div>
						{active && (
							<div className="mt-2 ml-8 h-1.5 overflow-hidden rounded-full bg-white/10">
								{step.progress === null ? (
									<div className="h-full w-1/3 animate-pulse rounded-full bg-brand" />
								) : (
									<div
										className="h-full rounded-full bg-brand transition-[width]"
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

/** Admin page: turns an uploaded music video into a karaoke-ready song in the songbook. */
export function UploadPage() {
	const [file, setFile] = useState<File | null>(null);
	const [title, setTitle] = useState("");
	const [artist, setArtist] = useState("");
	const [pastedLyrics, setPastedLyrics] = useState("");
	const [running, setRunning] = useState(false);
	const [steps, setSteps] = useState<StepState>({});
	const [error, setError] = useState<string | null>(null);
	/** The song just added, to review the lyrics of. */
	const [added, setAdded] = useState<StoredSong | null>(null);
	const [lyricsChanges, setLyricsChanges] = useState<LyricsChanges>();
	const { playing, play, stop } = useSongPlayer(setAdded);

	// Warn before leaving while a song is processing: closing or reloading the tab...
	useEffect(() => {
		if (!running) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [running]);

	// ...or going to another page of the app.
	const blocker = useBlocker(running);
	useEffect(() => {
		if (blocker.state !== "blocked") return;
		if (confirm("A song is still processing. Leave and lose the progress?")) blocker.proceed();
		else blocker.reset();
	}, [blocker]);

	const updateStep = (update: UploadStepUpdate) => setSteps((previous) => ({ ...previous, [update.step]: update }));

	const process = async () => {
		if (!file) return;
		setRunning(true);
		setError(null);
		setSteps({});
		setAdded(null);
		try {
			const info = { title: title.trim() || file.name.replace(/\.[^.]+$/, ""), artist: artist.trim() };
			const { video, bgm, vocals, lyricsChanges: changes, ...result } = await runPipeline(file, { ...info, lyrics: pastedLyrics }, updateStep);
			updateStep({ step: "save", status: "active", progress: 0 });
			const saved = await addSong(
				{ id: crypto.randomUUID(), ...info, createdAt: Date.now(), ...result, language: guessLanguage(result.lrc), notesVersion: NOTES_VERSION },
				{ upload: { type: file.type, name: file.name }, video, bgm, vocals },
				(progress) => updateStep({ step: "save", status: "active", progress }),
			);
			// Done: the step list has served its purpose, so swap it for the "added" banner.
			setSteps({});
			setAdded(saved);
			setLyricsChanges(changes);
			setFile(null);
			setTitle("");
			setArtist("");
			setPastedLyrics("");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setRunning(false);
		}
	};

	const saveSong = async (song: StoredSong, update: SongUpdate) => {
		try {
			setAdded(await updateSong(song.id, update));
		} catch (err) {
			alert(`Couldn't save: ${err instanceof Error ? err.message : err}`);
		}
	};

	return (
		<main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:py-14">
			<header>
				<h1 className="text-5xl md:text-6xl">Add a song</h1>
				<p className="mt-2 max-w-2xl text-lg text-white/60">
					Upload a music video. It's split into a backing track and vocals, and the lyrics are looked up
					online, pasted in, or transcribed from the vocals. The result is saved to the songbook.
				</p>
			</header>

			{!crossOriginIsolated && (
				<p className="rounded-2xl bg-orange/10 px-4 py-3 text-orange">
					This page isn't cross-origin isolated, so processing runs on a single thread and will be much slower.
				</p>
			)}

			<section className={`${panel} flex w-full max-w-2xl flex-col gap-5 p-6 md:p-8`}>
				<h2 className="text-3xl">New song</h2>
				<label className="group flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-white/15 bg-ink-900/60 p-8 text-center transition hover:border-magenta has-disabled:cursor-default">
					<span className="flex size-14 items-center justify-center rounded-full bg-brand shadow-lg shadow-pink/30 transition group-hover:scale-105">
						{file ? <FileVideo size={26} /> : <Upload size={26} />}
					</span>
					<span className="font-semibold">{file ? file.name : "Choose a video or audio file"}</span>
					<span className="text-sm text-white/50">
						{file ? `${(file.size / 1e6).toFixed(1)} MB` : "MP4, MOV, WebM, MP3…"}
					</span>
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
						aria-label="Song title"
						disabled={running}
						className={textField}
					/>
					<input
						value={artist}
						onChange={(event) => setArtist(event.target.value)}
						placeholder="Artist"
						aria-label="Artist"
						disabled={running}
						className={textField}
					/>
				</div>
				<label className="flex flex-col gap-2">
					<span className="text-sm text-white/60">
						Lyrics (optional). Paste them to have them timed to the singing; leave empty to look them up online.
					</span>
					<textarea
						value={pastedLyrics}
						onChange={(event) => setPastedLyrics(event.target.value)}
						placeholder="One line per lyric line"
						disabled={running}
						spellCheck={false}
						className="h-40 w-full resize-y rounded-2xl bg-ink-900 p-4 text-sm leading-relaxed text-white/90 ring-2 ring-transparent outline-none focus:ring-magenta disabled:opacity-60"
					/>
				</label>
				<button type="button" onClick={process} disabled={!file || running} className={`${primaryButton} py-3 text-lg`}>
					{running && <Loader2 size={20} className="animate-spin" />}
					{running ? "Processing…" : "Make it karaoke"}
				</button>
				{running && (
					<p className="text-sm text-white/50">
						This can take several minutes for a full song. Keep this tab open.
					</p>
				)}
				{(running || Object.keys(steps).length > 0) && <ProgressList steps={steps} />}
				{error && <p className="text-pink">Error: {error}</p>}
			</section>

			{added && (
				<>
					<div className={`${panel} flex max-w-2xl flex-wrap items-center gap-4 p-5`}>
						<span className="flex size-8 items-center justify-center rounded-full bg-magenta">
							<Check size={18} strokeWidth={3} />
						</span>
						<p className="min-w-0 flex-1 font-semibold">"{added.title}" is in the songbook.</p>
						<Link to="/solo" className={secondaryButton}>
							<BookOpen size={18} />
							Open songbook
						</Link>
					</div>
					<LyricsEditor
						key={added.id}
						song={added}
						changes={lyricsChanges}
						onSave={(update) => void saveSong(added, update)}
						onPlay={(lrc) => void play(added, lrc)}
						onSongChange={setAdded}
					/>
				</>
			)}

			{/* Over the page rather than instead of it, so lyric edits are still there after the song. */}
			{playing && <KaraokeStage song={playing} onExit={stop} />}
		</main>
	);
}
