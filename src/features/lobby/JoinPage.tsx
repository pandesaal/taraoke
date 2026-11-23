// Join Party, on a phone.
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { Loader2, ScanLine } from "lucide-react";
import { BrandHeader } from "../../components/BrandHeader";
import { Splash } from "../../components/Splash";
import { ServerWakingBanner } from "../../components/ServerWakingBanner";
import { primaryButton } from "../../components/styles";
import { FREE_GUESTS, PREMIUM_GUESTS } from "../../../shared/events";
import { saveName, savedName } from "../../lib/device";
import { PIN_LENGTH, PinInput } from "./PinInput";
import { PremiumPopup } from "./ui";
import { JoinError, useLobby } from "./useLobby";
import { useAccount } from "../account/useAccount";

const field =
	"w-full rounded-full bg-ink-600 px-5 py-3 text-lg text-white outline-none placeholder:text-white/40 focus:ring-2 focus:ring-magenta";

export function JoinPage() {
	const params = useParams();
	const navigate = useNavigate();
	const { status, me, room, joinRoom, leave, closedReason } = useLobby();
	const [pin, setPin] = useState(params.pin ?? "");
	// Until typed in: the signed-in account's name, else the name used last time.
	const { account } = useAccount();
	const [typed, setName] = useState<string | null>(null);
	const name = typed ?? (account?.displayName || savedName());
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [full, setFull] = useState(false);

	if (status === "resuming") return <Splash />;
	// Already in this party (e.g. scanned the QR again): carry on.
	if (me && (!params.pin || room?.pin === params.pin)) {
		return <Navigate to={me.role === "host" ? "/host/party" : "/party"} replace />;
	}

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			// Scanning another party's code while in one moves this phone over.
			if (me) leave();
			await joinRoom(pin.trim(), name.trim());
			saveName(name.trim());
			navigate("/party");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			if (err instanceof JoinError && err.code === "full") setFull(true);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="min-h-svh">
			<ServerWakingBanner />
			<BrandHeader />
			<main className="mx-auto flex max-w-md flex-col gap-6 px-6 py-10">
				<h1 className="text-5xl">Join Party</h1>
				{closedReason && <p className="text-white/70">{closedReason}</p>}

				{!params.pin && (
					<div className="flex items-start gap-3 rounded-2xl border border-white/20 p-4 text-white/80">
						<ScanLine size={28} className="shrink-0 text-orange" />
						<p>
							Scan the QR code on the big screen with your phone's camera, or type the party's
							PIN below.
						</p>
					</div>
				)}

				<form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
					<label className="flex flex-col gap-2">
						<span>Party PIN</span>
						<PinInput value={pin} onChange={setPin} autoFocus={!params.pin} />
					</label>
					<label className="flex flex-col gap-2">
						<span>Your name</span>
						<input
							value={name}
							onChange={(event) => setName(event.target.value)}
							maxLength={24}
							autoComplete="nickname"
							placeholder=""
							required
							autoFocus={Boolean(params.pin)}
							className={field}
						/>
					</label>

					{error && <p className="text-pink">{error}</p>}

					<button
						type="submit"
						disabled={busy || pin.length !== PIN_LENGTH || !name.trim()}
						className={`${primaryButton} py-3 text-lg`}>
						{busy && <Loader2 size={18} className="animate-spin" />}
						Join Party
					</button>
				</form>
			</main>

			{full && (
				<PremiumPopup
					feature={`A party with more than ${FREE_GUESTS} guests`}
					note={`This party is full. Its host can go Premium for up to ${PREMIUM_GUESTS} guests.`}
					onClose={() => setFull(false)}
				/>
			)}
		</div>
	);
}
