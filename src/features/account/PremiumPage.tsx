// Tara-oke Premium: what it adds, and a demo checkout (no real payment in the prototype).
import { useState } from "react";
import { Link } from "react-router";
import { Check, Crown, Loader2, Minus } from "lucide-react";
import { FREE_GROUPS } from "../../../shared/accounts";
import { FREE_GUESTS, PREMIUM_GUESTS } from "../../../shared/events";
import { primaryButton, secondaryButton } from "../../components/styles";
import { useAccount } from "./useAccount";

// Shown, never charged.
const PRICE = "₱149";

const ROWS: { feature: string; free: string | boolean; premium: string | boolean }[] = [
	{ feature: "Party size", free: `Up to ${FREE_GUESTS} guests`, premium: `Up to ${PREMIUM_GUESTS} guests` },
	{ feature: "Friend groups", free: `${FREE_GROUPS}`, premium: "Unlimited" },
	{ feature: "Watch highlights", free: true, premium: true },
	{ feature: "Download highlights", free: false, premium: true },
	{ feature: "Highlight filters on export", free: false, premium: true },
	{ feature: "Scoring, Versus and leaderboards", free: true, premium: true },
];

function Cell({ value }: { value: string | boolean }) {
	if (value === true)
		return <Check size={18} strokeWidth={3} className="mx-auto text-sunny" aria-label="Included" />;
	if (value === false)
		return <Minus size={18} className="mx-auto text-white/30" aria-label="Not included" />;
	return <span>{value}</span>;
}

export function PremiumPage() {
	const { account, setPremium } = useAccount();
	const [busy, setBusy] = useState(false);

	const change = async (on: boolean) => {
		setBusy(true);
		try {
			await setPremium(on);
		} finally {
			setBusy(false);
		}
	};

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col items-center gap-8 px-4 py-10 text-center">
			<div className="flex flex-col items-center gap-3">
				<span className="flex size-16 items-center justify-center rounded-full bg-brand shadow-lg shadow-pink/30">
					<Crown size={32} />
				</span>
				<div className="flex flex-col items-center">
					<h1 className="text-5xl">Tara-oke Premium</h1>
					<p className="text-white/70">Bigger parties, more groups, and your highlights to keep.</p>
				</div>
			</div>

			<table className="w-full overflow-hidden rounded-2xl bg-ink-700 text-sm sm:text-base">
				<thead>
					<tr className="border-b border-white/10">
						<th className="p-3 text-left font-semibold">Feature</th>
						<th className="p-3 font-semibold">Free</th>
						<th className="bg-brand/20 p-3 font-semibold">
							<span className="flex items-center justify-center gap-1">
								<Crown size={16} className="text-sunny" /> Premium
							</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{ROWS.map((row) => (
						<tr key={row.feature} className="border-b border-white/5 last:border-0">
							<td className="p-3 text-left">{row.feature}</td>
							<td className="p-3 text-white/80">
								<Cell value={row.free} />
							</td>
							<td className="bg-brand/10 p-3">
								<Cell value={row.premium} />
							</td>
						</tr>
					))}
				</tbody>
			</table>

			{account === undefined ? (
				<Loader2 size={24} className="animate-spin text-white/50" />
			) : !account ? (
				<Link to="../account" relative="path" className={primaryButton}>
					Sign in to go Premium
				</Link>
			) : account.premium ? (
				<div className="flex flex-col items-center gap-3">
					<p className="flex items-center gap-2 text-lg">
						<Crown size={20} className="text-sunny" /> You're Premium. Enjoy the bigger parties!
					</p>
					<button
						type="button"
						onClick={() => void change(false)}
						disabled={busy}
						className={secondaryButton}>
						Cancel Premium (demo)
					</button>
				</div>
			) : (
				<div className="flex flex-col items-center gap-2">
					<p className="font-display text-3xl">
						{PRICE} <span className="font-sans text-xs">/ month</span>
					</p>
					<button
						type="button"
						onClick={() => void change(true)}
						disabled={busy}
						className={`${primaryButton} px-8 py-3 text-lg`}>
						{busy ? <Loader2 size={18} className="animate-spin" /> : <Crown size={18} />} Go
						Premium
					</button>
					<p className="text-xs text-white/50">Demo only: nothing is charged.</p>
				</div>
			)}
		</main>
	);
}
