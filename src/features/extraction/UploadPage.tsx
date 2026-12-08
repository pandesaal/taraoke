import { useCallback, useEffect, useRef, useState } from "react";
import { guessLanguage } from "../../../shared/language";
import type { SongUpdate } from "../../../shared/songs";
import { Link, useBlocker } from "react-router";
import { BookOpen, Check, FileVideo, ListPlus, Loader2, RotateCcw, Upload, X } from "lucide-react";
import { panel, primaryButton, secondaryButton, textField } from "../../components/styles";
import { addSong, updateSong, type StoredSong } from "../../songs/library";
import { KaraokeStage } from "../stage/KaraokeStage";
import { NOTES_VERSION } from "../scoring/referenceNotes";
import { LyricsEditor } from "../songbook/LyricsEditor";
import { useSongPlayer } from "../songbook/useSongPlayer";
import type { LyricsChanges } from "./matchLyrics";
import { PIPELINE_STEPS, runPipeline, type StepId, type StepUpdate } from "./runPipeline";
import { nextJob, removeJob, retryJob, updateJob, type QueuedJob } from "./uploadQueue";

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

interface UploadJob extends QueuedJob {
	file: File;
	title: string;
	artist: string;
	lyrics: string;
	song?: StoredSong;
	changes?: LyricsChanges;
}

/** Runs one song through the pipeline and saves it to the songbook. */
async function processJob(job: UploadJob, updateStep: (update: UploadStepUpdate) => void) {
	const info = { title: job.title, artist: job.artist };
	const { video, bgm, vocals, lyricsChanges, ...result } = await runPipeline(job.file, { ...info, lyrics: job.lyrics }, updateStep);
	updateStep({ step: "save", status: "active", progress: 0 });
	const song = await addSong(
		{ id: crypto.randomUUID(), ...info, createdAt: Date.now(), ...result, language: guessLanguage(result.lrc), notesVersion: NOTES_VERSION },
		{ upload: { type: job.file.type, name: job.file.name }, video, bgm, vocals },
		(progress) => updateStep({ step: "save", status: "active", progress }),
	);
	return { song, changes: lyricsChanges };
}

function JobRow({
	job,
	steps,
	reviewing,
	onReview,
	onRetry,
	onRemove,
}: {
	job: UploadJob;
	steps: StepState;
	reviewing: boolean;
	onReview: () => void;
	onRetry: () => void;
	onRemove: () => void;
}) {
	return (
		<li className="flex flex-col gap-4 rounded-2xl bg-ink-900/60 p-4">
			<div className="flex items-center gap-3">
				<span className="flex size-8 shrink-0 items-center justify-center">
					{job.status === "processing" ? (
						<Loader2 size={20} className="animate-spin text-orange" />
					) : job.status === "done" ? (
						<span className="flex size-6 items-center justify-center rounded-full bg-magenta">
							<Check size={15} strokeWidth={3} />
						</span>
					) : (
						<FileVideo size={20} className={job.status === "failed" ? "text-pink" : "text-white/40"} />
					)}
				</span>
				<div className="min-w-0 flex-1">
					<p className="truncate font-semibold">{job.title}</p>
					<p className={`text-sm ${job.status === "failed" ? "break-words text-pink" : "truncate text-white/55"}`}>
						{job.status === "waiting"
							? `Waiting${job.artist ? ` · ${job.artist}` : ""}`
							: job.status === "processing"
								? "Processing…"
								: job.status === "done"
									? "In the songbook"
									: `Error: ${job.error}`}
					</p>
				</div>
				{job.status === "done" && (
					<button type="button" onClick={onReview} disabled={reviewing} className={secondaryButton}>
						{reviewing ? "Reviewing" : "Review lyrics"}
					</button>
				)}
				{job.status === "failed" && (
					<button type="button" onClick={onRetry} className={secondaryButton}>
						<RotateCcw size={16} />
						Retry
					</button>
				)}
				{(job.status === "waiting" || job.status === "failed") && (
					<button type="button" onClick={onRemove} aria-label={`Remove ${job.title}`} className="rounded-full p-2 text-white/55 transition hover:bg-white/10 hover:text-white">
						<X size={18} />
					</button>
				)}
			</div>
			{job.status === "processing" && <ProgressList steps={steps} />}
		</li>
	);
}

/** Admin page: turns uploaded music videos into karaoke-ready songs in the songbook, one at a time. */
export function UploadPage() {
	const [file, setFile] = useState<File | null>(null);
	const [title, setTitle] = useState("");
	const [artist, setArtist] = useState("");
	const [pastedLyrics, setPastedLyrics] = useState("");
	const [jobs, setJobs] = useState<UploadJob[]>([]);
	const [steps, setSteps] = useState<StepState>({});
	/** The added song whose lyrics are being reviewed. */
	const [added, setAdded] = useState<StoredSong | null>(null);
	const [lyricsChanges, setLyricsChanges] = useState<LyricsChanges>();
	const { playing, play, stop } = useSongPlayer(setAdded);
	const running = jobs.some((job) => job.status === "waiting" || job.status === "processing");

	// The worker loop reads the latest queue, not the one from when it started.
	const jobsRef = useRef<UploadJob[]>([]);
	const changeJobs = useCallback((change: (jobs: UploadJob[]) => UploadJob[]) => {
		jobsRef.current = change(jobsRef.current);
		setJobs(jobsRef.current);
	}, []);
	const addedRef = useRef(added);
	useEffect(() => {
		addedRef.current = added;
	}, [added]);

	// Warn before leaving while songs are processing: closing or reloading the tab...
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
		if (confirm("Songs are still processing. Leave and lose the queue?")) blocker.proceed();
		else blocker.reset();
	}, [blocker]);

	const updateStep = (update: UploadStepUpdate) => setSteps((previous) => ({ ...previous, [update.step]: update }));

	const working = useRef(false);
	const work = async () => {
		if (working.current) return;
		working.current = true;
		try {
			for (let job = nextJob(jobsRef.current); job; job = nextJob(jobsRef.current)) {
				const id = job.id;
				setSteps({});
				changeJobs((all) => updateJob(all, id, { status: "processing" }));
				try {
					const { song, changes } = await processJob(job, updateStep);
					changeJobs((all) => updateJob(all, id, { status: "done", song, changes }));
					// Open the first finished song for review, without replacing one already open.
					if (!addedRef.current) {
						setAdded(song);
						setLyricsChanges(changes);
					}
				} catch (err) {
					changeJobs((all) => updateJob(all, id, { status: "failed", error: err instanceof Error ? err.message : String(err) }));
				}
			}
		} finally {
			working.current = false;
			setSteps({});
		}
	};

	const enqueue = () => {
		if (!file) return;
		const job: UploadJob = {
			id: crypto.randomUUID(),
			status: "waiting",
			file,
			title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
			artist: artist.trim(),
			lyrics: pastedLyrics,
		};
		changeJobs((all) => [...all, job]);
		setFile(null);
		setTitle("");
		setArtist("");
		setPastedLyrics("");
		void work();
	};

	const retry = (id: string) => {
		changeJobs((all) => retryJob(all, id));
		void work();
	};

	// Keeps the queue's copy current, so reopening the review shows the latest edits.
	const reviewed = (song: StoredSong) => {
		setAdded(song);
		changeJobs((all) => all.map((job) => (job.song?.id === song.id ? { ...job, song } : job)));
	};

	const saveSong = async (song: StoredSong, update: SongUpdate) => {
		try {
			reviewed(await updateSong(song.id, update));
		} catch (err) {
			alert(`Couldn't save: ${err instanceof Error ? err.message : err}`);
		}
	};

	const finished = jobs.filter((job) => job.status === "done").length;

	return (
		<main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:py-14">
			<header>
				<h1 className="text-5xl md:text-6xl">Add songs</h1>
				<p className="mt-2 max-w-2xl text-lg text-white/60">
					Upload music videos. Each is split into a backing track and vocals, and the lyrics are looked up
					online, pasted in, or transcribed from the vocals. Songs are processed one at a time and saved to the songbook.
				</p>
			</header>

			{!crossOriginIsolated && (
				<p className="rounded-2xl bg-orange/10 px-4 py-3 text-orange">
					This page isn't cross-origin isolated, so processing runs on a single thread and will be much slower.
				</p>
			)}

			<div className="grid items-start gap-8 lg:grid-cols-2">
				<section className={`${panel} flex w-full flex-col gap-5 p-6 md:p-8`}>
					<h2 className="text-3xl">New song</h2>
					<label className="group flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-white/15 bg-ink-900/60 p-8 text-center transition hover:border-magenta">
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
							className="sr-only"
							onChange={(event) => {
								const chosen = event.target.files?.[0] ?? null;
								setFile(chosen);
								if (chosen && !title) setTitle(chosen.name.replace(/\.[^.]+$/, ""));
								// Lets the same file be picked again after it's queued.
								event.target.value = "";
							}}
						/>
					</label>
					<div className="grid gap-3 sm:grid-cols-2">
						<input
							value={title}
							onChange={(event) => setTitle(event.target.value)}
							placeholder="Song title"
							aria-label="Song title"
							className={textField}
						/>
						<input
							value={artist}
							onChange={(event) => setArtist(event.target.value)}
							placeholder="Artist"
							aria-label="Artist"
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
							spellCheck={false}
							className="h-40 w-full resize-y rounded-2xl bg-ink-900 p-4 text-sm leading-relaxed text-white/90 ring-2 ring-transparent outline-none focus:ring-magenta"
						/>
					</label>
					<button type="button" onClick={enqueue} disabled={!file} className={`${primaryButton} py-3 text-lg`}>
						{running ? <ListPlus size={20} /> : null}
						{running ? "Add to queue" : "Make it karaoke"}
					</button>
				</section>

				{jobs.length > 0 && (
					<section className={`${panel} flex w-full flex-col gap-4 p-6 md:p-8`}>
						<div className="flex items-center gap-3">
							<h2 className="flex-1 text-3xl">Queue</h2>
							{finished > 0 && (
								<button
									type="button"
									onClick={() => changeJobs((all) => all.filter((job) => job.status !== "done"))}
									className={secondaryButton}>
									Clear done
								</button>
							)}
						</div>
						{running && (
							<p className="text-sm text-white/50">
								A full song can take several minutes. Keep this tab open until the queue is done.
							</p>
						)}
						<ol className="flex flex-col gap-3">
							{jobs.map((job) => (
								<JobRow
									key={job.id}
									job={job}
									steps={steps}
									reviewing={Boolean(job.song && added?.id === job.song.id)}
									onReview={() => {
										if (!job.song) return;
										setAdded(job.song);
										setLyricsChanges(job.changes);
									}}
									onRetry={() => retry(job.id)}
									onRemove={() => changeJobs((all) => removeJob(all, job.id))}
								/>
							))}
						</ol>
					</section>
				)}
			</div>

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
						onSongChange={reviewed}
					/>
				</>
			)}

			{/* Over the page rather than instead of it, so lyric edits are still there after the song. */}
			{playing && <KaraokeStage song={playing} onExit={stop} />}
		</main>
	);
}
