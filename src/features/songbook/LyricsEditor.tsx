import { useEffect, useRef, useState } from "react";
import { ChevronDown, ClipboardPaste, Loader2, Play, RefreshCw, Save } from "lucide-react";
import { formatLrcTime } from "../../../shared/lrc";
import { LANGUAGE_NAMES, SONG_LANGUAGES, type SongLanguage } from "../../../shared/language";
import type { SongUpdate } from "../../../shared/songs";
import type { LyricsChanges } from "../extraction/matchLyrics";
import { panel, primaryButton, secondaryButton } from "../../components/styles";
import type { StoredSong } from "../../songs/library";
import { resyncLyrics, timePastedLyrics } from "../extraction/savedSongs";
import { CoverPicker } from "./CoverPicker";

/** Lines left out and sung again when the lyrics were matched to the singing. */
function ChangesPanel({ changes, onFind }: { changes: LyricsChanges; onFind: (line: string) => void }) {
	if (!changes.dropped.length && !changes.repeated.length) return null;
	return (
		<div className="grid gap-4 rounded-2xl bg-ink-900/60 p-4 text-sm sm:grid-cols-2">
			<div>
				<h3 className="font-semibold text-white/80">Left out, not sung in this video ({changes.dropped.length})</h3>
				<ul className="mt-2 flex flex-col gap-1 text-white/45">
					{changes.dropped.map((text, i) => (
						<li key={i} className="line-through">
							{text}
						</li>
					))}
				</ul>
			</div>
			<div>
				<h3 className="font-semibold text-white/80">Sung again ({changes.repeated.length})</h3>
				<ul className="mt-2 flex flex-col gap-1">
					{changes.repeated.map(({ time, text }, i) => {
						const line = `[${formatLrcTime(time)}]${text}`;
						return (
							<li key={i}>
								<button
									type="button"
									onClick={() => onFind(line)}
									title="Find in the lyrics"
									className="cursor-pointer text-left text-orange hover:underline">
									<span className="font-mono text-white/45 tabular-nums">{formatLrcTime(time)}</span> {text}
								</button>
							</li>
						);
					})}
				</ul>
			</div>
		</div>
	);
}

/** Shows a song's LRC lyrics to fix up, play along with, and save. */
export function LyricsEditor({
	song,
	onSave,
	onPlay,
	onSongChange,
	changes: initialChanges,
}: {
	song: StoredSong;
	/** After a change saved straight away, like the cover. */
	onSongChange: (song: StoredSong) => void;
	/** What matching to the singing changed, if it did. */
	changes?: LyricsChanges;
	onSave: (update: SongUpdate) => void;
	onPlay: (lrc: string) => void;
}) {
	const [lrc, setLrc] = useState(song.lrc);
	const [resyncing, setResyncing] = useState(false);
	const [resyncMessage, setResyncMessage] = useState<string | null>(null);
	const [source, setSource] = useState(song.lyricsSource);
	const [pasting, setPasting] = useState(false);
	const [pasted, setPasted] = useState("");
	const [timing, setTiming] = useState(false);
	const [changes, setChanges] = useState(initialChanges);
	const textRef = useRef<HTMLTextAreaElement>(null);
	const changed = lrc !== song.lrc || source !== song.lyricsSource;
	const sectionRef = useRef<HTMLElement>(null);

	// Bring the editor into view when a song is picked from the list.
	useEffect(() => {
		sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
	}, []);

	// Fills the editor with freshly aligned lyrics, to review before saving.
	const resync = async () => {
		setResyncing(true);
		setResyncMessage(null);
		try {
			const aligned = await resyncLyrics(song);
			if (aligned) {
				setLrc(aligned);
				setSource("lrclib");
				setChanges(undefined);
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

	// Times pasted lyrics to the vocals, to review before saving.
	const timePasted = async () => {
		setTiming(true);
		setResyncMessage(null);
		try {
			const timed = await timePastedLyrics(song, pasted);
			if (timed) {
				setLrc(timed.lrc);
				setSource("pasted");
				setChanges(timed.changes);
				setPasting(false);
				setResyncMessage("Timed to the singing. Check it with Play, then save.");
			} else {
				setResyncMessage("These lyrics don't match what's sung in the song.");
			}
		} catch (err) {
			setResyncMessage(`Couldn't time the lyrics: ${err instanceof Error ? err.message : String(err)}`);
		} finally {
			setTiming(false);
		}
	};

	const find = (line: string) => {
		const text = textRef.current;
		const at = lrc.indexOf(line);
		if (!text || at < 0) return;
		text.focus();
		text.setSelectionRange(at, at + line.length);
		text.scrollTop = (lrc.slice(0, at).split("\n").length - 3) * parseFloat(getComputedStyle(text).lineHeight);
	};

	return (
		<section ref={sectionRef} className={`${panel} flex scroll-mt-6 flex-col gap-4 p-6 md:p-8`}>
			<CoverPicker song={song} onChange={onSongChange} />
			<div>
				<div className="flex flex-wrap items-center justify-between gap-3">
					<h2 className="text-3xl">Review lyrics</h2>
					<label className="flex items-center gap-2 text-sm text-white/60">
						Language
						<select
							value={song.language ?? "en"}
							onChange={(event) => onSave({ language: event.target.value as SongLanguage })}
							className="cursor-pointer appearance-none rounded-full bg-ink-900 py-1.5 pr-9 pl-4 text-white ring-2 ring-transparent outline-none focus:ring-magenta">
							{SONG_LANGUAGES.map((language) => (
								<option key={language} value={language}>
									{LANGUAGE_NAMES[language]}
								</option>
							))}
						</select>
						<ChevronDown size={16} className="pointer-events-none -ml-9 text-white/70" />
					</label>
				</div>
				<p className="mt-2 max-w-3xl text-white/60">
					{source === "lrclib"
						? "Lyrics are from LRCLIB, timed for the studio track and aligned line by line to your video. Check that the timing lines up."
						: source === "pasted"
							? "Lyrics were pasted in and timed to the singing. Check that the timing lines up."
							: "Lyrics were transcribed from the vocals and will have mistakes. Paste the real lyrics to fix them."}{" "}
					Each line is <code className="text-orange">[mm:ss.xx] text</code>; a line with only a time
					clears the screen.
				</p>
			</div>
			{changes && <ChangesPanel changes={changes} onFind={find} />}
			<textarea
				ref={textRef}
				value={lrc}
				onChange={(event) => setLrc(event.target.value)}
				spellCheck={false}
				className="h-80 w-full resize-y rounded-2xl bg-ink-900 p-4 font-mono text-sm leading-relaxed text-white/90 ring-2 ring-transparent outline-none focus:ring-magenta"
			/>
			<div className="flex flex-wrap gap-3">
				<button type="button" onClick={() => onPlay(lrc)} className={primaryButton}>
					<Play size={18} fill="currentColor" />
					Play
				</button>
				<button
					type="button"
					onClick={() => onSave({ lrc, lyricsSource: source })}
					disabled={!changed}
					className={secondaryButton}>
					<Save size={18} />
					Save lyrics
				</button>
				<button type="button" onClick={() => setPasting((open) => !open)} className={secondaryButton}>
					<ClipboardPaste size={18} />
					Paste lyrics
				</button>
				{song.lyricsSource === "lrclib" && (
					<button
						type="button"
						onClick={() => void resync()}
						disabled={resyncing}
						className={`${secondaryButton} disabled:cursor-wait`}>
						<RefreshCw size={18} className={resyncing ? "animate-spin" : undefined} />
						{resyncing ? "Re-syncing…" : "Re-sync lyrics"}
					</button>
				)}
			</div>
			{pasting && (
				<div className="flex flex-col gap-3">
					<textarea
						value={pasted}
						onChange={(event) => setPasted(event.target.value)}
						placeholder="Paste the plain lyrics, one line per lyric line"
						disabled={timing}
						spellCheck={false}
						className="h-48 w-full resize-y rounded-2xl bg-ink-900 p-4 text-sm leading-relaxed text-white/90 ring-2 ring-transparent outline-none focus:ring-magenta"
					/>
					<button
						type="button"
						onClick={() => void timePasted()}
						disabled={timing || !pasted.trim()}
						className={`${primaryButton} self-start disabled:cursor-wait`}>
						{timing && <Loader2 size={18} className="animate-spin" />}
						{timing ? "Listening to the vocals…" : "Time to the singing"}
					</button>
				</div>
			)}
			{resyncMessage && <p className="text-sm text-white/60">{resyncMessage}</p>}
		</section>
	);
}
