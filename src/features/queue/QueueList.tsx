// The party queue: what's singing now and what's up next.
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Ellipsis, Trash2 } from "lucide-react";
import type { Playback, QueueItem, RoomState } from "../../../shared/events";
import { SongCover } from "../../components/SongCover";
import { playbackTimeMs } from "../../lib/serverClock";
import { formatTime } from "../../lib/format";
import { useLobby } from "../lobby/useLobby";
import { ConfirmModal } from "../lobby/ui";
import { useQueue } from "./useQueue";

// Arrow keys on the bar jump this far.
const KEY_STEP_MS = 5000;

/** Thin progress bar that follows the host's playback without re-rendering. */
export function PlaybackProgress({
	playback,
	onSeek,
	className = "",
}: {
	playback: Playback | null;
	onSeek?: (ms: number) => void;
	className?: string;
}) {
	const barRef = useRef<HTMLDivElement>(null);
	const trackRef = useRef<HTMLDivElement>(null);
	const timeRef = useRef<HTMLSpanElement>(null);
	const totalRef = useRef<HTMLSpanElement>(null);
	const labelRef = useRef<HTMLSpanElement>(null);
	// The fraction being dragged to, while dragging.
	const drag = useRef<number | null>(null);
	const duration = playback?.durationMs ?? null;
	const seekable = Boolean(onSeek && duration && (playback?.status === "playing" || playback?.status === "paused"));

	useEffect(() => {
		let frame = 0;
		const tick = () => {
			const time = playback ? Math.max(0, playbackTimeMs(playback)) : 0;
			const fraction = drag.current ?? (duration ? Math.min(1, time / duration) : 0);
			barRef.current?.style.setProperty("width", `${fraction * 100}%`);
			// 0:00 rather than blank before there's a song, so the layout doesn't shift.
			if (timeRef.current) timeRef.current.textContent = formatTime(duration ? time : 0);
			if (totalRef.current) totalRef.current.textContent = formatTime(duration ?? 0);
			const label = labelRef.current;
			if (label) {
				label.style.display = drag.current === null ? "none" : "block";
				label.style.left = `${fraction * 100}%`;
				label.textContent = formatTime(fraction * (duration ?? 0));
			}
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [playback, duration]);

	const fractionAt = (clientX: number) => {
		const rect = trackRef.current?.getBoundingClientRect();
		return rect ? Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) : 0;
	};
	const current = playback ? Math.max(0, playbackTimeMs(playback)) : 0;

	return (
		<div className={`flex items-center gap-3 ${className}`}>
			<span ref={timeRef} className="font-mono text-xs text-white/80 tabular-nums" />
			<div
				ref={trackRef}
				role={seekable ? "slider" : undefined}
				tabIndex={seekable ? 0 : undefined}
				aria-label={seekable ? "Song position" : undefined}
				aria-valuemin={seekable ? 0 : undefined}
				aria-valuemax={seekable ? Math.round((duration ?? 0) / 1000) : undefined}
				aria-valuenow={seekable ? Math.round(current / 1000) : undefined}
				aria-valuetext={seekable ? formatTime(current) : undefined}
				onPointerDown={(event) => {
					if (!seekable) return;
					event.currentTarget.setPointerCapture(event.pointerId);
					drag.current = fractionAt(event.clientX);
				}}
				onPointerMove={(event) => {
					if (drag.current !== null) drag.current = fractionAt(event.clientX);
				}}
				onPointerUp={() => {
					if (drag.current !== null && duration) onSeek?.(drag.current * duration);
					drag.current = null;
				}}
				onPointerCancel={() => (drag.current = null)}
				onKeyDown={(event) => {
					if (!seekable || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
					event.preventDefault();
					const now = playback ? Math.max(0, playbackTimeMs(playback)) : 0;
					onSeek?.(now + (event.key === "ArrowRight" ? KEY_STEP_MS : -KEY_STEP_MS));
				}}
				className={`group relative flex-1 touch-none py-2 outline-none ${seekable ? "cursor-pointer" : ""}`}>
				<div className="h-1 rounded-full bg-white/30 group-focus-visible:ring-2 group-focus-visible:ring-white">
					<div ref={barRef} className="relative h-full w-0 rounded-full bg-sunny">
						<span
							className={`absolute top-1/2 right-0 size-3 translate-x-1/2 -translate-y-1/2 rounded-full bg-sunny transition-transform ${
								seekable ? "group-hover:scale-150" : ""
							}`}
						/>
					</div>
				</div>
				<span
					ref={labelRef}
					className="absolute bottom-full mb-1 hidden -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 font-mono text-xs text-white tabular-nums shadow"
				/>
			</div>
			<span ref={totalRef} className="font-mono text-xs text-white/80 tabular-nums" />
		</div>
	);
}

/** Asks before stopping the song on stage; the queue stays. */
export function StopSongModal({ title, onClose }: { title: string; onClose: () => void }) {
	const { stop } = useQueue();
	return (
		<ConfirmModal
			title="Stop this song?"
			message={<>"{title}" stops for everyone. The queue stays as it is.</>}
			confirmLabel="Stop song"
			onConfirm={() => {
				onClose();
				stop();
			}}
			onClose={onClose}
		/>
	);
}

/** "Currently singing…" banner. */
export function NowSinging({ room }: { room: RoomState }) {
	const { skip } = useQueue();
	const { socket } = useLobby();
	const [stopping, setStopping] = useState(false);
	if (!room.current) return null;
	const button =
		"cursor-pointer rounded-full bg-white/20 px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-white/30";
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
			<PlaybackProgress playback={room.playback} onSeek={(ms) => socket.emit("playback:seek", ms)} className="mt-3" />
			<div className="mt-4 flex flex-wrap gap-2">
				<button type="button" onClick={() => setStopping(true)} className={button}>
					Stop song
				</button>
				{room.queue.length > 0 && (
					<button type="button" onClick={skip} className={button}>
						Skip
					</button>
				)}
			</div>
			{stopping && <StopSongModal title={room.current.title} onClose={() => setStopping(false)} />}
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
