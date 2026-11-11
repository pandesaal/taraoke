// "How will you be playing?": picks what this device is for. The choice is
// remembered, so next time the app goes straight there; tapping the app name
// (/?pick) comes back here to change it.
import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { MicVocal, Monitor, User, type LucideIcon } from "lucide-react";
import logo from "../../assets/logo.png";
import { Splash } from "../../components/Splash";
import { canHost, saveRole, savedRole, type DeviceRole } from "../../lib/device";
import { useLobby } from "./useLobby";

interface RoleOption {
	role: DeviceRole;
	title: string;
	description: string;
	// Placeholder icons until the final SVGs are in.
	icon: LucideIcon;
}

const ROLES: RoleOption[] = [
	{
		role: "host",
		title: "Host Display",
		description:
			"Makes this device act as a karaoke machine. It will play the audio and will not be able to take microphone input.",
		icon: Monitor,
	},
	{
		role: "mic",
		title: "Pocket Mic",
		description:
			"Takes microphone input. Join a party to sing, pick songs and add them to the queue.",
		icon: MicVocal,
	},
	{
		role: "solo",
		title: "Solo",
		description: "Everything on this device: find songs and sing with the music and lyrics right here.",
		icon: User,
	},
];

const ROLE_HOME: Record<DeviceRole, string> = { host: "/host", mic: "/party", solo: "/solo" };

export function StartPage() {
	const [params] = useSearchParams();
	const navigate = useNavigate();
	const { status, room, me, leave } = useLobby();
	const [picking] = useState(() => params.has("pick") || !savedRole());

	if (!picking) {
		// The URL can force the host role on screens that don't look like it (some TV browsers).
		const role = params.get("role") === "host" ? "host" : savedRole()!;
		return <Navigate to={ROLE_HOME[role]} replace />;
	}
	if (status === "resuming") return <Splash />;

	const roles = ROLES.filter((option) => option.role !== "host" || canHost());
	const partyRole: DeviceRole | null = room && me ? (me.role === "host" ? "host" : "mic") : null;

	const choose = (role: DeviceRole) => {
		// Switching roles leaves the current party.
		if (partyRole && partyRole !== role) leave();
		saveRole(role);
		navigate(ROLE_HOME[role]);
	};

	return (
		<main className="flex min-h-svh flex-col items-center justify-center gap-8 px-4 py-12 text-center">
			<img src={logo} alt="" className="size-28 animate-pop-in rounded-[1.75rem] shadow-2xl shadow-pink/30" />
			<div>
				<h1 className="text-5xl text-brand md:text-6xl">Tara-oke</h1>
				<p className="mt-3 text-xl text-white/80">How will you be playing?</p>
			</div>

			{room && partyRole && (
				<p className="text-sm text-white/60">
					You're in <span className="font-semibold text-white">{room.name}</span>. Picking another role
					leaves it.
				</p>
			)}

			<ul className={`grid w-full max-w-4xl gap-4 ${roles.length === 3 ? "md:grid-cols-3" : "sm:grid-cols-2"}`}>
				{roles.map(({ role, title, description, icon: Icon }) => (
					<li key={role}>
						<button
							type="button"
							onClick={() => choose(role)}
							className={`flex h-full w-full cursor-pointer flex-col items-center gap-3 rounded-2xl bg-ink-700 p-6 transition hover:bg-ink-600 focus-visible:ring-2 focus-visible:ring-magenta focus-visible:outline-none ${
								partyRole === role ? "ring-2 ring-magenta" : ""
							}`}>
							<Icon size={44} strokeWidth={1.5} className="text-white" />
							<span className="text-2xl font-semibold">{title}</span>
							<span className="text-sm text-white/70">{description}</span>
						</button>
					</li>
				))}
			</ul>

			<p className="text-sm text-white/45">You can change this later by tapping the app name at the top.</p>
		</main>
	);
}
