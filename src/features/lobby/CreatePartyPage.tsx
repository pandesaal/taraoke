// Create Party, on the Host Display: Solo or Group, and an optional party name.
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Loader2 } from "lucide-react";
import { MAX_GUESTS, type PartyMode } from "../../../shared/events";
import { BrandHeader } from "../../components/BrandHeader";
import { Splash } from "../../components/Splash";
import { primaryButton, secondaryButton } from "../../components/styles";
import { canHost } from "../../lib/device";
import { useLobby } from "./useLobby";

const MODES: { mode: PartyMode; label: string; description: string }[] = [
	{
		mode: "group",
		label: `Group (up to ${MAX_GUESTS})`,
		description: "Friends join from their phones and sing together or against each other.",
	},
	{ mode: "solo", label: "Solo", description: "Just you and your phone. Versus Mode starts off." },
];

export function CreatePartyPage() {
	const { status, me, createRoom, closedReason } = useLobby();
	const navigate = useNavigate();
	const [mode, setMode] = useState<PartyMode>("group");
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
			await createRoom(name, mode);
			navigate("/host/party");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="min-h-svh">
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
								{MODES.map((option) => (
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

						{error && <p className="text-pink">{error}</p>}

						<div className="flex flex-wrap justify-center gap-3">
							<button type="submit" disabled={busy} className={`${primaryButton} px-8 py-3 text-lg`}>
								{busy && <Loader2 size={18} className="animate-spin" />}
								Create Party
							</button>
							<Link to="/?pick" className={secondaryButton}>
								Back
							</Link>
						</div>
					</form>
				)}
			</main>
		</div>
	);
}
