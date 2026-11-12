// The party queue: what's singing now and what's up next. Anyone can skip,
// reorder and remove.
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Ellipsis, Trash2, X } from "lucide-react";
import type { Playback, QueueItem, RoomState } from "../../../shared/events";
import { SongCover } from "../../components/SongCover";
import { playbackTimeMs } from "../../lib/serverClock";
import { formatTime } from "../../lib/format";
import { useQueue } from "./useQueue";

/** Thin progress bar that follows the host's playback without re-rendering. */
export function PlaybackProgress({ playback, className = "" }: { playback: Playback | null; className?: string }) {
	const barRef = useRef<HTMLDivElement>(null);
	const timeRef = useRef<HTMLSpanElement>(null);
	const totalRef = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		let frame = 0;
		const tick = () => {
			const duration = playback?.durationMs;
			const time = playback ? Math.max(0, playbackTimeMs(playback)) : 0;
			const fraction = duration ? Math.min(1, time / duration) : 0;
			barRef.current?.style.setProperty("width", `${fraction * 100}%`);
			// 0:00 rather than blank before there's a song, so the layout doesn't shift.
			if (timeRef.current) timeRef.current.textContent = formatTime(duration ? time : 0);
			if (totalRef.current) totalRef.current.textContent = formatTime(duration ?? 0);
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [playback]);

	return (
		<div className={`flex items-center gap-3 ${className}`}>
			<span ref={timeRef} className="font-mono text-xs text-white/80 tabular-nums" />
			<div className="h-1 flex-1 rounded-full bg-white/30">
				<div ref={barRef} className="relative h-full w-0 rounded-full bg-sunny">
					<span className="absolute top-1/2 right-0 size-3 translate-x-1/2 -translate-y-1/2 rounded-full bg-sunny" />
				</div>
			</div>
			<span ref={totalRef} className="font-mono text-xs text-white/80 tabular-nums" />
		</div>
	);
}

/** "Currently singing…" banner. */
export function NowSinging({ room }: { room: RoomState }) {
	const { skip } = useQueue();
	if (!room.current) return null;
	return (
		<div className="relative rounded-b-3xl bg-brand px-6 pt-8 pb-5 shadow-lg shadow-pink/20 sm:rounded-3xl">
			<p className="text-sm text-white/90">Currently singing…</p>
			<div className="mt-1 flex items-center gap-4">
				<SongCover
					songId={room.current.songId}
					hasCover={room.current.cover === true}
					className="size-16 rounded-xl shadow-md shadow-black/20"
				/>
				<div className="min-w-0">
					<p className="truncate font-display text-3xl tracking-wide">{room.current.title}</p>
					<p className="truncate text-sm text-white/90">{room.current.artist}</p>
				</div>
			</div>
			<PlaybackProgress playback={room.playback} className="mt-3" />
			<button
				type="button"
				onClick={skip}
				aria-label="Skip this song"
				title="Skip"
				className="absolute top-3 right-3 flex size-9 cursor-pointer items-center justify-center rounded-full bg-flame/90 text-white transition hover:bg-flame">
				<X size={18} strokeWidth={2.5} />
			</button>
		</div>
	);
}

function QueueRow({ item, index, count, addedBy }: { item: QueueItem; index: number; count: number; addedBy?: string }) {
	const { remove, move } = useQueue();
	const [open, setOpen] = useState(false);
	const menu = "flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-sm hover:bg-white/10 disabled:cursor-default disabled:opacity-30";
	return (
		<li className="relative flex items-center gap-3 py-2">
			<SongCover songId={item.songId} hasCover={item.cover === true} colorIndex={index} iconSize={20} className="size-12 rounded-lg" />
			<div className="min-w-0 flex-1">
				<p className="truncate text-xl">{item.title}</p>
				<p className="truncate text-sm text-white/60">
					{item.artist}
					{addedBy && ` · added by ${addedBy}`}
				</p>
			</div>
			<button
				type="button"
				onClick={() => setOpen((value) => !value)}
				aria-label={`Options for ${item.title}`}
				aria-expanded={open}
				className="cursor-pointer rounded-full p-2 text-white/70 transition hover:bg-white/10">
				<Ellipsis size={20} />
			</button>
			{open && (
				<div
					className="absolute top-full right-0 z-10 w-44 overflow-hidden rounded-xl bg-ink-600 py-1 shadow-xl shadow-black/40"
					onMouseLeave={() => setOpen(false)}>
					<button type="button" className={menu} disabled={index === 0} onClick={() => (move(item.id, index - 1), setOpen(false))}>
						<ArrowUp size={16} /> Move up
					</button>
					<button type="button" className={menu} disabled={index === count - 1} onClick={() => (move(item.id, index + 1), setOpen(false))}>
						<ArrowDown size={16} /> Move down
					</button>
					<button type="button" className={`${menu} text-pink`} onClick={() => (remove(item.id), setOpen(false))}>
						<Trash2 size={16} /> Remove
					</button>
				</div>
			)}
		</li>
	);
}

export function UpNext({ room }: { room: RoomState }) {
	const nameOf = (id: string) => room.players.find((p) => p.id === id)?.name;
	return (
		<section className="flex flex-col gap-2">
			<h2 className="text-3xl">Up Next</h2>
			{room.queue.length === 0 ? (
				<p className="text-white/50">Nothing queued. Add songs from Discover.</p>
			) : (
				<ol className="flex flex-col">
					{room.queue.map((item, index) => (
						<QueueRow key={item.id} item={item} index={index} count={room.queue.length} addedBy={nameOf(item.addedBy)} />
					))}
				</ol>
			)}
		</section>
	);
}
