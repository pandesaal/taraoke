// Create Party, on the Host Display: Solo or Group, and an optional party name.
import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Loader2 } from "lucide-react";
import { FREE_GUESTS, PREMIUM_GUESTS, type PartyMode } from "../../../shared/events";
import { BrandHeader } from "../../components/BrandHeader";
import { Splash } from "../../components/Splash";
import { ServerWakingBanner } from "../../components/ServerWakingBanner";
import { primaryButton, secondaryButton } from "../../components/styles";
import { canHost } from "../../lib/device";
import { useLobby } from "./useLobby";
import type { FriendGroup, PublicUser } from "../../../shared/accounts";
import { useAccount } from "../account/useAccount";
import { FriendChecklist } from "../friends/FriendChecklist";
import { getFriends, getGroups, toggled } from "../friends/friendsApi";
import { setPendingInvites } from "../social/pendingInvites";

const modes = (premium: boolean): { mode: PartyMode; label: string; description: string }[] => [
	{
		mode: "group",
		label: `Group (up to ${premium ? PREMIUM_GUESTS : FREE_GUESTS})`,
		description: premium
			? "Friends join from their phones and sing together or against each other."
			: `Friends join from their phones and sing together or against each other. Premium: up to ${PREMIUM_GUESTS}.`,
	},
	{ mode: "solo", label: "Solo", description: "Just you and your phone. Versus Mode starts off." },
];

/** Signed-in hosts can invite a group or some friends as the party starts (like the "Add friends to party" mockup). */
function InvitePicker({ chosen, setChosen }: { chosen: Set<string>; setChosen: (next: Set<string>) => void }) {
	const [friends, setFriends] = useState<PublicUser[] | null>(null);
	const [groups, setGroups] = useState<FriendGroup[]>([]);
	useEffect(() => {
		getFriends().then((list) => setFriends(list.friends), () => setFriends([]));
		getGroups().then(setGroups, () => {});
	}, []);
	if (!friends || friends.length === 0) return null;

	const toggleGroup = (group: FriendGroup) => {
		const ids = group.members.map((m) => m.id);
		const all = ids.length > 0 && ids.every((id) => chosen.has(id));
		const next = new Set(chosen);
		for (const id of ids) {
			if (all) next.delete(id);
			else next.add(id);
		}
		setChosen(next);
	};

	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-lg">Invite friends (optional)</h2>
			{groups.length > 0 && (
				<div className="flex flex-wrap gap-2">
					{groups.map((group) => {
						const on = group.members.length > 0 && group.members.every((m) => chosen.has(m.id));
						return (
							<button
								key={group.id}
								type="button"
								onClick={() => toggleGroup(group)}
								aria-pressed={on}
								className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-semibold transition ${on ? "bg-magenta" : "bg-ink-700 hover:bg-ink-600"}`}>
								{group.name} · {group.members.length}
							</button>
						);
					})}
				</div>
			)}
			<FriendChecklist friends={friends} chosen={chosen} onToggle={(id) => setChosen(toggled(chosen, id))} />
		</section>
	);
}

export function CreatePartyPage() {
	const { status, me, createRoom, closedReason } = useLobby();
	const { account } = useAccount();
	const [invited, setInvited] = useState<Set<string>>(new Set());
	const navigate = useNavigate();
	const [mode, setMode] = useState<PartyMode>("group");
	const [online, setOnline] = useState(false);
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	if (status === "resuming") return <Splash />;
	if (me?.role === "host") return <Navigate to="/host/party" replace />;
	if (me) return <Navigate to="/party" replace />;

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			setPendingInvites([...invited]);
			await createRoom(name, mode, online);
			navigate("/host/party");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="min-h-svh">
			<ServerWakingBanner />
			<BrandHeader />
			<main className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-10 sm:px-6 md:py-14">
				<h1 className="text-5xl">Create Party</h1>

				{closedReason && <p className="text-white/70">{closedReason}</p>}

				{!canHost() ? (
					<div className="flex flex-col items-start gap-4">
						<p className="text-lg text-white/80">
							Hosting needs a laptop, tablet or TV, since the host plays the songs for everyone. On a phone,
							join a party as a Pocket Mic instead.
						</p>
						<Link to="/join" className={primaryButton}>
							Join a party
						</Link>
					</div>
				) : (
					<form onSubmit={(event) => void submit(event)} className="flex flex-col gap-10">
						<div className="grid gap-10 md:grid-cols-2">
							<fieldset className="flex flex-col gap-4">
								<legend className="mb-3 text-lg">Who's singing?</legend>
								{modes(account?.premium ?? false).map((option) => (
									<label key={option.mode} className="flex w-fit cursor-pointer items-start gap-3">
										<input
											type="radio"
											name="mode"
											checked={mode === option.mode}
											onChange={() => setMode(option.mode)}
											className="mt-1.5 size-4 accent-magenta"
										/>
										<span>
											<span className="block text-lg">{option.label}</span>
											<span className="block text-sm text-white/60">{option.description}</span>
										</span>
									</label>
								))}
							</fieldset>

							<label className="flex flex-col gap-3">
								<span className="text-lg">Party Name (optional)</span>
								<input
									value={name}
									onChange={(event) => setName(event.target.value)}
									maxLength={24}
									placeholder="My Party 1…"
									className="w-full rounded-full bg-ink-600 px-5 py-2.5 text-white outline-none placeholder:text-white/40 focus:ring-2 focus:ring-magenta"
								/>
							</label>
						</div>

						<fieldset className="flex flex-col gap-4">
							<legend className="mb-3 text-lg">Where's everyone?</legend>
							{[
								{ value: false, label: "Together", description: "This screen plays the song for the room." },
								{ value: true, label: "Online", description: "Everyone hears the song on their own phone, wherever they are." },
							].map((option) => (
								<label key={option.label} className="flex w-fit cursor-pointer items-start gap-3">
									<input
										type="radio"
										name="place"
										checked={online === option.value}
										onChange={() => setOnline(option.value)}
										className="mt-1.5 size-4 accent-magenta"
									/>
									<span>
										<span className="block text-lg">{option.label}</span>
										<span className="block text-sm text-white/60">{option.description}</span>
									</span>
								</label>
							))}
						</fieldset>

						{account && <InvitePicker chosen={invited} setChosen={setInvited} />}

						{error && <p className="text-pink">{error}</p>}

						<div className="flex flex-wrap justify-center gap-3">
							<button type="submit" disabled={busy} className={`${primaryButton} px-8 py-3 text-lg`}>
								{busy && <Loader2 size={18} className="animate-spin" />}
								{invited.size ? `Create Party & invite ${invited.size}` : "Create Party"}
							</button>
							<Link to="/" className={secondaryButton}>
								Back
							</Link>
						</div>
					</form>
				)}
			</main>
		</div>
	);
}
