// Create Party, on the Host Display: guest limit and an optional party name.
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Crown, Loader2 } from "lucide-react";
import { GUEST_LIMITS, PREMIUM_GUEST_LIMIT, type GuestLimit } from "../../../shared/events";
import { BrandHeader } from "../../components/BrandHeader";
import { Splash } from "../../components/Splash";
import { primaryButton, secondaryButton } from "../../components/styles";
import { canHost } from "../../lib/device";
import { PremiumPopup } from "./ui";
import { useLobby } from "./useLobby";

const LIMIT_LABELS: Record<GuestLimit, string> = { 5: "2-5", 10: "6-10", 20: "11-20" };

export function CreatePartyPage() {
	const { status, me, createRoom, closedReason } = useLobby();
	const navigate = useNavigate();
	const [guestLimit, setGuestLimit] = useState<GuestLimit>(5);
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [premium, setPremium] = useState(false);

	if (status === "resuming") return <Splash />;
	if (me?.role === "host") return <Navigate to="/host/party" replace />;
	if (me) return <Navigate to="/party" replace />;

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			await createRoom(name, guestLimit);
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
							<fieldset className="flex flex-col gap-3">
								<legend className="mb-3 text-lg">How many guests are you expecting?</legend>
								{GUEST_LIMITS.map((limit) => {
									const locked = limit === PREMIUM_GUEST_LIMIT;
									return (
										<label
											key={limit}
											className={`flex w-fit cursor-pointer items-center gap-3 text-lg ${locked ? "text-white/40" : ""}`}>
											<input
												type="radio"
												name="guests"
												checked={guestLimit === limit}
												onChange={() => (locked ? setPremium(true) : setGuestLimit(limit))}
												onClick={() => locked && setPremium(true)}
												className="size-4 accent-magenta"
											/>
											{LIMIT_LABELS[limit]}
											{locked && <Crown size={16} className="text-orange" />}
										</label>
									);
								})}
								<button
									type="button"
									onClick={() => setPremium(true)}
									className="w-fit cursor-pointer text-sm text-orange hover:underline">
									Purchase premium to unlock
								</button>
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

			{premium && <PremiumPopup feature="Parties of 11 to 20 guests" onClose={() => setPremium(false)} />}
		</div>
	);
}
