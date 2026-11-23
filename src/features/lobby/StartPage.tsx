// "How will you be playing?": where a device lands whenever it isn't in a party.
import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { MicVocal, Monitor, User, type LucideIcon } from "lucide-react";
import logo from "../../assets/logo.png";
import { Splash } from "../../components/Splash";
import { ServerWakingBanner } from "../../components/ServerWakingBanner";
import { canHost } from "../../lib/device";
import { PartyOverModal } from "../scores/Standings";
import { ProfileButton } from "../account/ProfileButton";
import { FriendParties } from "../social/FriendParties";
import { useLobby } from "./useLobby";

type DeviceRole = "host" | "mic" | "solo";

interface RoleOption {
	role: DeviceRole;
	title: string;
	description: string;
	// Placeholder icons until the final SVGs are in.
	icon: LucideIcon;
	to: string;
}

const ROLES: RoleOption[] = [
	{
		role: "host",
		title: "Host Display",
		description:
			"Makes this device act as a karaoke machine. It will play the audio and will not be able to take microphone input.",
		icon: Monitor,
		to: "/host",
	},
	{
		role: "mic",
		title: "Pocket Mic",
		description: "Takes microphone input. Join a party to sing, pick songs and add them to the queue.",
		icon: MicVocal,
		to: "/join",
	},
	{
		role: "solo",
		title: "Solo",
		description: "Everything on this device: find songs and sing with the music and lyrics right here.",
		icon: User,
		to: "/solo",
	},
];

export function StartPage() {
	const navigate = useNavigate();
	const { status, me, closedReason, closedSummary } = useLobby();
	const [summarySeen, setSummarySeen] = useState<typeof closedSummary>(null);

	if (status === "resuming") return <Splash />;
	if (me) return <Navigate to={me.role === "host" ? "/host/party" : "/party"} replace />;

	// Host Display is hidden on phones; `?role=host` in the URL shows it anyway (see canHost).
	const roles = ROLES.filter((option) => option.role !== "host" || canHost());

	return (
		<main className="relative flex min-h-svh flex-col items-center justify-center gap-8 px-4 py-12 text-center">
			<ServerWakingBanner />
			<ProfileButton
				to="/profile"
				size={36}
				className="absolute top-4 right-4 flex size-11 items-center justify-center rounded-full bg-ink-700 text-white/80 transition hover:text-white"
			/>
			<img src={logo} alt="" className="size-28 animate-pop-in rounded-[1.75rem] shadow-2xl shadow-pink/30" />
			<div>
				<h1 className="text-5xl text-brand md:text-6xl">Tara-oke</h1>
				<p className="mt-3 text-xl text-white/80">How will you be playing?</p>
			</div>

			{closedReason && <p className="rounded-full bg-ink-700 px-5 py-2 text-white/80">{closedReason}</p>}
			<FriendParties />
			{closedSummary && closedSummary.songs > 0 && summarySeen !== closedSummary && (
				<PartyOverModal summary={closedSummary} onClose={() => setSummarySeen(closedSummary)} />
			)}

			<ul className={`grid w-full max-w-4xl gap-4 ${roles.length === 3 ? "md:grid-cols-3" : "sm:grid-cols-2"}`}>
				{roles.map(({ role, title, description, icon: Icon, to }) => (
					<li key={role}>
						<button
							type="button"
							onClick={() => navigate(to)}
							className="flex h-full w-full cursor-pointer flex-col items-center gap-3 rounded-2xl bg-ink-700 p-6 transition hover:bg-ink-600 focus-visible:ring-2 focus-visible:ring-magenta focus-visible:outline-none">
							<Icon size={44} strokeWidth={1.5} className="text-white" />
							<span className="text-2xl font-semibold">{title}</span>
							<span className="text-sm text-white/70">{description}</span>
						</button>
					</li>
				))}
			</ul>
		</main>
	);
}
