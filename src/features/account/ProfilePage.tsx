// Your profile. Used under /profile, /host/party/profile and /party/profile.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Crown, Loader2, Pencil, Users } from "lucide-react";
import type { HistoryEntry } from "../../../shared/accounts";
import { primaryButton, secondaryButton } from "../../components/styles";
import { hasCover } from "../../../shared/songs";
import { listSongs, type StoredSong } from "../../songs/library";
import { Toggle } from "../lobby/ui";
import { Avatar } from "./Avatar";
import { SongRow } from "./SongRow";
import { getFriends } from "../friends/friendsApi";
import type { HighlightClip } from "../../../shared/highlights";
import { myClips } from "../highlights/highlightsApi";
import { HighlightReel, KEPT_NOTE } from "../highlights/HighlightReel";
import { useAccount } from "./useAccount";
import { SERVER_URL } from "../../lib/serverUrl";
import { authFetch } from "../../lib/session";

const box = "min-h-40 rounded-2xl bg-ink-700 p-3";
const empty = "p-2 text-white/50";

export function ProfilePage() {
	const { account, signOut, update } = useAccount();
	const [songs, setSongs] = useState<StoredSong[]>([]);
	const [activity, setActivity] = useState<HistoryEntry[] | null>(null);
	const [friends, setFriends] = useState<number | null>(null);
	const [clips, setClips] = useState<HighlightClip[]>([]);
	const accountId = account?.id;

	useEffect(() => {
		listSongs().then(setSongs, () => {});
	}, []);
	useEffect(() => {
		if (!accountId) return;
		authFetch(`${SERVER_URL}/api/account/me/activity`)
			.then((r) => r.json())
			.then((body) => setActivity(body.activity ?? []), () => setActivity([]));
		getFriends().then((list) => setFriends(list.friends.length), () => {});
		myClips().then(setClips, () => {});
	}, [accountId]);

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
					<h1 className="flex items-center gap-2 truncate text-4xl">
						{account.displayName}
						{account.premium && <Crown size={24} className="shrink-0 text-sunny" aria-label="Premium" />}
					</h1>
					<p className="text-white/60">
						@{account.username} ·{" "}
						<Link to="../friends" relative="path" className="whitespace-nowrap hover:underline">
							{friends ?? "…"} {friends === 1 ? "friend" : "friends"}
						</Link>
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2 max-md:w-full sm:gap-3">
					<Link to="../premium" relative="path" className={`${secondaryButton} px-4 py-1.5 text-sm`}>
						<Crown size={14} /> {account.premium ? "Manage Premium" : "Premium"}
					</Link>
					<Link to="../friends" relative="path" className={`${secondaryButton} px-4 py-1.5 text-sm`}>
						<Users size={14} /> Friends
					</Link>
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
					<div className={box}>
						{account.favorites.length === 0 ? (
							<p className={empty}>No favourites yet. Tap the heart on a song to add it.</p>
						) : (
							<ul>
								{account.favorites.map((id, i) => {
									const song = songs.find((s) => s.id === id);
									return song && <SongRow key={id} song={{ songId: id, title: song.title, artist: song.artist }} hasCover={hasCover(song)} index={i} />;
								})}
							</ul>
						)}
					</div>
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
					<div className={box}>
						{activity === null ? (
							<Loader2 size={20} className="m-2 animate-spin text-white/50" />
						) : activity.length === 0 ? (
							<p className={empty}>Songs you sing in parties show up here.</p>
						) : (
							<ul>
								{activity.map((entry, i) => (
									<SongRow
										key={`${entry.songId}-${entry.at}`}
										song={entry}
										hasCover={hasCover(songs.find((s) => s.id === entry.songId))}
										index={i}>
										<div className="text-right">
											<p className="font-display text-2xl text-brand tabular-nums">{entry.score}</p>
											<p className="text-xs text-white/50">
												{entry.party} · {new Date(entry.at).toLocaleDateString()}
											</p>
										</div>
									</SongRow>
								))}
							</ul>
						)}
					</div>
				</section>
			</div>

			<section className="flex flex-col gap-2">
				<h2 className="font-sans text-base font-semibold">Highlights</h2>
				{clips.length === 0 ? (
					<p className="rounded-2xl bg-ink-700 p-5 text-white/50">
						Highlights from parties you're signed in to show up here.
					</p>
				) : (
					<HighlightReel clips={clips} autoPlay={false} className="max-w-3xl" />
				)}
				<p className="text-sm text-white/50">{KEPT_NOTE}</p>
			</section>
		</main>
	);
}
