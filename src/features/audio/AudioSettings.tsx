// Volume, key and speed of the backing track. Anyone in the party can change them.
import { useState, type ReactNode } from "react";
import { Lock, Minus, Plus } from "lucide-react";
import { AUDIO_RANGE, DEFAULT_AUDIO, DEFAULT_HOST_OUTPUT_MS, LYRICS_NUDGE, type AudioSettings, type RoomState } from "../../../shared/events";
import { useLobby } from "../lobby/useLobby";
import { CalibrationModal } from "../host/CalibrationModal";

type Key = keyof AudioSettings;

const LABELS: Record<Key, { label: string; show: (value: number) => string }> = {
	volume: { label: "Instrumental", show: (v) => `${Math.round(v * 100)}%` },
	transpose: { label: "Transpose", show: (v) => (v > 0 ? `+${v}` : String(v)) },
	tuning: { label: "Pitch", show: (v) => `${v} Hz` },
	speed: { label: "Speed", show: (v) => `${Math.round(v * 100)}%` },
};

function SliderRow({ name, label, audio, disabled }: { name: Key; label?: string; audio: AudioSettings; disabled: boolean }) {
	const { socket } = useLobby();
	const { min, max, step } = AUDIO_RANGE[name];
	// Shown until the party's value moves off `base`, so quick taps build on each other.
	const [pending, setPending] = useState<{ value: number; base: number } | null>(null);
	const value = pending && pending.base === audio[name] ? pending.value : audio[name];
	const shown = label ?? LABELS[name].label;
	const set = (next: number) => {
		const clamped = Number(Math.min(max, Math.max(min, next)).toFixed(4));
		setPending({ value: clamped, base: audio[name] });
		socket.emit("audio:settings", { [name]: clamped });
	};
	const button =
		"flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 disabled:cursor-default disabled:opacity-30";
	return (
		<div className={`grid grid-cols-[6rem_1fr] items-center gap-3 ${disabled ? "opacity-50" : ""}`}>
			<span className="text-sm">{shown}</span>
			<div className="flex flex-col">
				<span className="text-center text-xs text-white/70 tabular-nums">{LABELS[name].show(value)}</span>
				<div className="flex items-center gap-1">
					<button type="button" className={button} disabled={disabled || value <= min} onClick={() => set(value - step)} aria-label={`Lower ${shown}`}>
						<Minus size={16} />
					</button>
					<input
						type="range"
						min={min}
						max={max}
						step={step}
						value={value}
						disabled={disabled}
						onChange={(event) => set(Number(event.target.value))}
						aria-label={shown}
						className="h-1 w-full cursor-pointer accent-pink disabled:cursor-default"
					/>
					<button type="button" className={button} disabled={disabled || value >= max} onClick={() => set(value + step)} aria-label={`Raise ${shown}`}>
						<Plus size={16} />
					</button>
				</div>
			</div>
		</div>
	);
}

/** Moves the current song's lyrics for everyone; not saved, and back to +0.0 s on the next song. */
function LyricsNudge({ room }: { room: RoomState }) {
	const { socket } = useLobby();
	const value = room.lyricsNudgeMs ?? 0;
	const off = !room.current;
	const button =
		"flex-1 cursor-pointer rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold transition hover:bg-white/20 disabled:cursor-default disabled:opacity-30";
	return (
		<div className={`flex flex-col gap-2 ${off ? "opacity-50" : ""}`}>
			<div className="flex items-center gap-3">
				<button
					type="button"
					className={button}
					disabled={off || value <= -LYRICS_NUDGE.limit}
					onClick={() => socket.emit("lyrics:nudge", -LYRICS_NUDGE.step)}>
					Earlier
				</button>
				<span className="w-16 text-center text-sm tabular-nums">
					{value < 0 ? "−" : "+"}
					{(Math.abs(value) / 1000).toFixed(1)} s
				</span>
				<button
					type="button"
					className={button}
					disabled={off || value >= LYRICS_NUDGE.limit}
					onClick={() => socket.emit("lyrics:nudge", LYRICS_NUDGE.step)}>
					Later
				</button>
			</div>
			<p className="text-sm text-white/60">
				{off ? "Works while a song is on." : "Moves the lyrics on every screen, for this song only."}
			</p>
		</div>
	);
}

/** "Key: +2" with − and + either side, for the screen before a song (locked once it starts). */
export function KeyStepper({ room }: { room: RoomState }) {
	const { socket } = useLobby();
	const status = room.playback?.status;
	const locked = status === "playing" || status === "paused";
	const { min, max, step } = AUDIO_RANGE.transpose;
	// Shown until the party's key moves off `base`, so quick presses build on each other (as in SliderRow).
	const [pending, setPending] = useState<{ value: number; base: number } | null>(null);
	const party = room.audio.transpose;
	const value = pending && pending.base === party ? pending.value : party;
	const move = (by: number) => {
		const next = Math.min(max, Math.max(min, value + by));
		setPending({ value: next, base: party });
		socket.emit("audio:settings", { transpose: next });
	};
	const button =
		"flex size-10 cursor-pointer items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 disabled:cursor-default disabled:opacity-30";
	return (
		<div className="flex items-center gap-3">
			<button type="button" className={button} disabled={locked || value <= min} onClick={() => move(-step)} aria-label="Lower the key">
				<Minus size={18} />
			</button>
			<span className="w-24 text-center text-lg font-semibold tabular-nums">Key: {LABELS.transpose.show(value)}</span>
			<button type="button" className={button} disabled={locked || value >= max} onClick={() => move(step)} aria-label="Raise the key">
				<Plus size={18} />
			</button>
		</div>
	);
}

/** Host only: the speakers' measured delay, and the tap-along to measure it again. */
function SpeakerDelay({ room }: { room: RoomState }) {
	const [calibrating, setCalibrating] = useState(false);
	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<span>Speaker delay: {room.hostOutputMs ?? DEFAULT_HOST_OUTPUT_MS} ms</span>
			<button
				type="button"
				onClick={() => setCalibrating(true)}
				className="cursor-pointer rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold transition hover:bg-white/20">
				Calibrate
			</button>
			{calibrating && <CalibrationModal onClose={() => setCalibrating(false)} />}
		</div>
	);
}

export function AudioSettingsPanel({
	room,
	canSetVolume = true,
	extra,
}: {
	room: RoomState;
	/** Online, only the host sets the party volume. */
	canSetVolume?: boolean;
	/** More controls for the Volume card, like this phone's own volume. */
	extra?: ReactNode;
}) {
	const { socket, me } = useLobby();
	const status = room.playback?.status;
	// Changing the key or speed mid-song would throw everyone's score off.
	const locked = status === "playing" || status === "paused";
	const card = "flex flex-col gap-4 rounded-2xl bg-ink-700 p-5";

	return (
		<section className="flex flex-col gap-6">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="text-5xl">Audio Settings</h1>
				<button
					type="button"
					onClick={() => socket.emit("audio:settings", locked ? { volume: DEFAULT_AUDIO.volume } : DEFAULT_AUDIO)}
					className="cursor-pointer rounded-full bg-flame px-4 py-1.5 text-sm font-semibold transition hover:brightness-110">
					Reset Settings
				</button>
			</div>
			<div className="grid gap-6 md:grid-cols-2">
				<div className="flex flex-col gap-2">
					<h2 className="font-sans text-base font-semibold">Volume Controls</h2>
					<div className={card}>
						<SliderRow
							name="volume"
							label={room.online ? "Party volume" : undefined}
							audio={room.audio}
							disabled={!canSetVolume}
						/>
						{!canSetVolume && <p className="text-sm text-white/60">The host sets the party volume.</p>}
						{extra}
					</div>
				</div>
				<div className="flex flex-col gap-2">
					<h2 className="font-sans text-base font-semibold">Instrumental Controls</h2>
					<div className={card}>
						<SliderRow name="transpose" audio={room.audio} disabled={locked} />
						<SliderRow name="tuning" audio={room.audio} disabled={locked} />
						<SliderRow name="speed" audio={room.audio} disabled={locked} />
						{locked && (
							<p className="flex items-center gap-2 text-sm text-white/60">
								<Lock size={14} /> Key and speed can change between songs.
							</p>
						)}
					</div>
				</div>
				<div className="flex flex-col gap-2">
					<h2 className="font-sans text-base font-semibold">Lyrics timing (this song)</h2>
					<div className={card}>
						<LyricsNudge room={room} />
					</div>
				</div>
				{me?.role === "host" && (
					<div className="flex flex-col gap-2">
						<h2 className="font-sans text-base font-semibold">Speakers</h2>
						<div className={card}>
							<SpeakerDelay room={room} />
						</div>
					</div>
				)}
			</div>
		</section>
	);
}
