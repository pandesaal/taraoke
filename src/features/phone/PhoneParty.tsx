// A Pocket Mic during a party: Discover, Mic (center) and Queue tabs.
import { useState } from "react";
import { Link, Navigate, NavLink, Outlet, useMatch } from "react-router";
import { Camera, CircleHelp, ListMusic, Mic, MicOff, Search, Share, SlidersVertical, WifiOff } from "lucide-react";
import logo from "../../assets/logo.png";
import { Splash } from "../../components/Splash";
import { primaryButton, secondaryButton } from "../../components/styles";
import { joinUrl } from "../../lib/device";
import { JoinQr } from "../lobby/JoinQr";
import { ConfirmModal, Modal } from "../lobby/ui";
import { useLobby } from "../lobby/useLobby";
import { NowSinging, UpNext } from "../queue/QueueList";
import { SongPicker } from "../queue/SongPicker";
import { PartyStandings } from "../scores/Standings";
import { AudioSettingsPanel } from "../audio/AudioSettings";
import { ProfileButton } from "../account/ProfileButton";
import { PhoneSingerProvider } from "./PhoneSingerProvider";
import { usePhoneSinger } from "./usePhoneSinger";
import { PhoneQuiz } from "../quiz/PhoneQuiz";
import { RangeCheck } from "./RangeCheck";
import { JoinGuide } from "./JoinGuide";
import { joinGuideSeen } from "./joinGuideSeen";
import { noteName } from "./stableNote";
import { useVoiceRange } from "./useVoiceRange";

export function PhoneParty() {
	const { status, room, me, leave } = useLobby();
	const [leaving, setLeaving] = useState(false);
	// Shown on this device's first join, and again from the "?".
	const [guide, setGuide] = useState(() => !joinGuideSeen());
	const onMicTab = useMatch({ path: "/party", end: true }) !== null;

	if (status === "resuming") return <Splash />;
	// Not in a party (left, removed, or it ended): back to choosing how to play.
	if (!room || !me) return <Navigate to="/" replace />;
	if (me.role === "host") return <Navigate to="/host/party" replace />;

	return (
		<PhoneSingerProvider>
			<div className="flex h-dvh flex-col overflow-hidden">
				<header className="flex items-center gap-3 bg-white px-4 py-2 text-ink">
					<Link to="/party" aria-label="Tara-oke: back to the mic">
						<img src={logo} alt="" className="size-8 rounded-lg" />
					</Link>
					<div className="min-w-0 flex-1">
						<p className="truncate font-semibold">{room.name}</p>
						<p className="text-xs text-ink/60">
							Singing as{" "}
							<span
								style={{ color: me.color }}
								className="font-bold [text-shadow:0_0_1px_rgb(0_0_0/0.5)]">
								{me.name}
							</span>{" "}
							· PIN {room.pin}
						</p>
					</div>
					<button
						type="button"
						onClick={() => setGuide(true)}
						aria-label="How to play"
						title="How to play"
						className="cursor-pointer rounded-full p-2 text-orange hover:bg-orange/10">
						<CircleHelp size={20} />
					</button>
					<ProfileButton
						to="/party/profile"
						size={26}
						className="rounded-full p-1 text-orange hover:bg-orange/10"
					/>
					<Link
						to="/party/audio"
						aria-label="Audio settings"
						title="Audio settings"
						className="rounded-full p-2 text-orange hover:bg-orange/10">
						<SlidersVertical size={20} />
					</Link>
					<button
						type="button"
						onClick={() => setLeaving(true)}
						className="cursor-pointer rounded-full px-3 py-1 text-sm font-semibold text-orange hover:bg-orange/10">
						Leave
					</button>
				</header>
				{status === "reconnecting" && (
					<p className="flex items-center justify-center gap-2 bg-flame px-4 py-1 text-sm">
						<WifiOff size={14} /> Reconnecting…
					</p>
				)}
				{/* Room for the Stage button; the mic panel makes its own. */}
				<div
					className={`relative z-0 min-h-0 flex-1 overflow-y-auto overscroll-contain ${room.quiz || onMicTab ? "" : "pb-6"}`}>
					{room.quiz ? <PhoneQuiz room={room} quiz={room.quiz} meId={me.id} /> : <Outlet />}
				</div>
				{!room.quiz && <TabBar />}
			</div>
			{guide && <JoinGuide onClose={() => setGuide(false)} />}
			{leaving && (
				<ConfirmModal
					title="Leave the party?"
					message={
						<>You'll stop singing in "{room.name}". You can scan the QR code again to rejoin.</>
					}
					confirmLabel="Leave"
					onConfirm={leave}
					onClose={() => setLeaving(false)}
				/>
			)}
		</PhoneSingerProvider>
	);
}

function TabBar() {
	const tab = ({ isActive }: { isActive: boolean }) =>
		`flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-medium ${isActive ? "text-magenta" : "text-ink"}`;
	return (
		<nav
			aria-label="Party"
			className="relative z-1000000 flex items-end bg-white pb-[env(safe-area-inset-bottom)]">
			<NavLink to="/party/discover" className={tab}>
				<Search size={26} strokeWidth={2.5} className="text-orange" />
				Songbook
			</NavLink>
			<NavLink to="/party" end className={({ isActive }) => `${tab({ isActive })} -mt-6`}>
				<span className="flex size-14 items-center justify-center rounded-full bg-brand text-white shadow-lg shadow-pink/30">
					<Mic size={28} strokeWidth={2.5} />
				</span>
				Stage
			</NavLink>
			<NavLink to="/party/queue" className={tab}>
				<ListMusic size={26} strokeWidth={2.5} className="text-orange" />
				Queue
			</NavLink>
		</nav>
	);
}

export function PhoneAudio() {
	const { room } = useLobby();
	const { deviceVolume, setDeviceVolume } = usePhoneSinger();
	if (!room) return null;
	return (
		<main className="p-4 [&_h1]:text-4xl">
			<AudioSettingsPanel
				room={room}
				canSetVolume={!room.online}
				extra={room.online && <MyVolume value={deviceVolume} onChange={setDeviceVolume} />}
			/>
			<MyVoiceRange />
		</main>
	);
}

/** The singer's range from the range check, with a redo and a clear. */
function MyVoiceRange() {
	const [range, setRange] = useVoiceRange();
	const [checking, setChecking] = useState(false);
	return (
		<section className="mt-4 flex flex-col gap-3 rounded-2xl bg-ink-700 p-5">
			<h2 className="text-2xl">My voice range</h2>
			<p className="text-white/80">
				{range ? `${noteName(range.lowMidi)} to ${noteName(range.highMidi)}` : "Not checked yet. Songs follow your octave as you sing."}
			</p>
			<div className="flex flex-wrap gap-3">
				<button type="button" onClick={() => setChecking(true)} className={primaryButton}>
					{range ? "Redo range check" : "Do the range check"}
				</button>
				{range && (
					<button type="button" onClick={() => setRange(null)} className={secondaryButton}>
						Clear
					</button>
				)}
			</div>
			{checking && (
				<Modal title="Range check" onClose={() => setChecking(false)}>
					<RangeCheck
						onDone={(found) => {
							setRange(found);
							setChecking(false);
						}}
						onSkip={() => setChecking(false)}
					/>
				</Modal>
			)}
		</section>
	);
}

/** Online: how loud the song is on this phone, on top of the party volume. */
export function MyVolume({ value, onChange }: { value: number; onChange: (value: number) => void }) {
	return (
		<label className="grid grid-cols-[6rem_1fr_3rem] items-center gap-3 text-sm">
			My volume
			<input
				type="range"
				min={0}
				max={1}
				step={0.05}
				value={value}
				onChange={(event) => onChange(Number(event.target.value))}
				className="h-1 w-full cursor-pointer accent-pink"
			/>
			<span className="text-right text-xs text-white/70 tabular-nums">{Math.round(value * 100)}%</span>
		</label>
	);
}

export function PhoneDiscover() {
	return (
		<main className="flex flex-col gap-4 p-4">
			<SongPicker compact />
		</main>
	);
}

export function PhoneQueue() {
	const { room, me } = useLobby();
	const [sharing, setSharing] = useState(false);
	if (!room) return null;
	const url = joinUrl(room.pin);

	const share = async () => {
		if (navigator.share) {
			try {
				await navigator.share({ title: `Join ${room.name} on Tara-oke`, url });
				return;
			} catch (err) {
				if (err instanceof DOMException && err.name === "AbortError") return;
			}
		}
		setSharing(true);
	};

	return (
		<main className="flex min-h-full flex-col gap-6 pb-6">
			{room.current ? (
				<NowSinging room={room} />
			) : (
				<p className="px-4 pt-6 text-white/60">Nothing is playing yet.</p>
			)}
			<div className="flex flex-col gap-4 px-4">
				{room.clipCount > 0 && (
					<Link to="../highlights" relative="path" className={`${secondaryButton} self-start`}>
						<Camera size={16} /> Watch highlights ({room.clipCount})
					</Link>
				)}
				<UpNext room={room} />
			</div>
			<div className="px-4">
				<PartyStandings room={room} meId={me?.id} />
			</div>
			<button type="button" onClick={() => void share()} className={`${primaryButton} mx-auto mt-auto`}>
				Share QR Code <Share size={16} />
			</button>
			{sharing && (
				<Modal title="Invite friends" onClose={() => setSharing(false)}>
					<JoinQr url={url} pin={room.pin} size={220} />
				</Modal>
			)}
		</main>
	);
}

/** Big round mic switch, like the "ON" button in the designs. */
export function MicButton({
	on,
	onToggle,
	disabled,
}: {
	on: boolean;
	onToggle: () => void;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			onClick={onToggle}
			disabled={disabled}
			aria-pressed={on}
			aria-label={on ? "Turn mic off" : "Turn mic on"}
			className="flex cursor-pointer flex-col items-center gap-1 disabled:cursor-default disabled:opacity-40">
			<span
				className={`flex size-16 items-center justify-center rounded-full shadow-lg transition ${
					on ? "bg-brand text-white shadow-pink/40" : "bg-ink-600 text-white/60"
				}`}>
				{on ? <Mic size={30} strokeWidth={2.5} /> : <MicOff size={30} strokeWidth={2.5} />}
			</span>
			<span className="font-display text-lg">{on ? "ON" : "OFF"}</span>
		</button>
	);
}
