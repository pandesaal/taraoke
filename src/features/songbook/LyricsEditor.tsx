import { useEffect, useRef, useState } from "react";
import { Play, RefreshCw, Save } from "lucide-react";
import { panel, primaryButton, secondaryButton } from "../../components/styles";
import type { StoredSong } from "../../songs/library";
import { resyncLyrics } from "../extraction/savedSongs";

/** Shows a song's LRC lyrics to fix up, play along with, and save. */
export function LyricsEditor({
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
		<section ref={sectionRef} className={`${panel} flex scroll-mt-6 flex-col gap-4 p-6 md:p-8`}>
			<div>
				<h2 className="text-3xl">
					Review lyrics <span className="text-brand">· {song.title}</span>
				</h2>
				<p className="mt-2 max-w-3xl text-white/60">
					{song.lyricsSource === "lrclib"
						? "Lyrics are from LRCLIB, timed for the studio track and aligned line by line to your video. Check that the timing lines up."
						: "Lyrics were transcribed from the vocals and will have mistakes."}{" "}
					Each line is <code className="text-orange">[mm:ss.xx] text</code>; a line with only a time clears the screen.
				</p>
			</div>
			<textarea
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
				<button type="button" onClick={() => onSave(lrc)} disabled={!changed} className={secondaryButton}>
					<Save size={18} />
					Save lyrics
				</button>
				{song.lyricsSource === "lrclib" && (
					<button
						type="button"
						onClick={() => void resync()}
						disabled={resyncing}
						className={`${secondaryButton} disabled:cursor-wait`}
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
