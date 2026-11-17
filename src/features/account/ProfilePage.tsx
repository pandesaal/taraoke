// Your profile. Used under /profile, /host/party/profile and /party/profile.
import { Link } from "react-router";
import { Loader2, Pencil } from "lucide-react";
import { primaryButton } from "../../components/styles";
import { Toggle } from "../lobby/ui";
import { Avatar } from "./Avatar";
import { useAccount } from "./useAccount";

const box = "min-h-40 rounded-2xl bg-ink-700 p-5 text-white/50";

export function ProfilePage() {
	const { account, signOut, update } = useAccount();

	if (account === undefined) return <Loader2 size={28} className="mx-auto mt-16 animate-spin text-white/50" />;
	if (!account)
		return (
			<main className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center">
				<h1 className="text-5xl">Profile</h1>
				<p className="text-white/70">Sign in to keep your scores, favourite songs and friends.</p>
				<Link to="../account" relative="path" className={primaryButton}>
					Sign in
				</Link>
			</main>
		);

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6">
			<div className="flex flex-wrap items-center gap-4">
				<Avatar account={account} size={72} className="ring-2 ring-white/20" />
				<div className="min-w-0 flex-1">
					<h1 className="truncate text-4xl">{account.displayName}</h1>
					<p className="text-white/60">@{account.username} · 0 friends</p>
				</div>
				<div className="flex items-center gap-3">
					<Link to="edit" className={`${primaryButton} px-4 py-1.5 text-sm`}>
						<Pencil size={14} /> Edit Profile
					</Link>
					<button
						type="button"
						onClick={() => void signOut()}
						className="cursor-pointer rounded-full px-3 py-1.5 text-sm font-semibold text-white/70 hover:text-white">
						Sign out
					</button>
				</div>
			</div>

			<div className="grid gap-6 md:grid-cols-[1fr_2fr]">
				<section className="flex flex-col gap-2">
					<h2 className="font-sans text-base font-semibold">Favorite songs</h2>
					<p className={box}>No favourites yet.</p>
				</section>
				<section className="flex flex-col gap-2">
					<div className="flex items-center justify-between gap-3">
						<h2 className="font-sans text-base font-semibold">Recent activity</h2>
						<label className="flex items-center gap-2 text-sm">
							Show scores
							<Toggle
								label="Show my scores to others"
								checked={!account.private}
								onChange={(show) => void update({ private: !show })}
							/>
						</label>
					</div>
					<p className={box}>Songs you sing in parties show up here.</p>
				</section>
			</div>
		</main>
	);
}
