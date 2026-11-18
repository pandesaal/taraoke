// Someone else's profile: name, picture and favourites for anyone; recent songs for friends.
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Loader2, Lock } from "lucide-react";
import type { PublicProfile } from "../../../shared/accounts";
import { hasCover } from "../../../shared/songs";
import { listSongs, type StoredSong } from "../../songs/library";
import { Avatar } from "../account/Avatar";
import { SongRow } from "../account/SongRow";
import { getProfile } from "./friendsApi";
import { RelationButton } from "./RelationButton";

const box = "min-h-40 rounded-2xl bg-ink-700 p-3";
const empty = "p-2 text-white/50";

export function UserProfilePage() {
	const { username = "" } = useParams();
	const [profile, setProfile] = useState<{ username: string; data: PublicProfile } | null>(null);
	const [error, setError] = useState<{ username: string; message: string } | null>(null);
	const [songs, setSongs] = useState<StoredSong[]>([]);

	useEffect(() => {
		listSongs().then(setSongs, () => {});
	}, []);
	useEffect(() => {
		getProfile(username).then(
			(data) => setProfile({ username, data }),
			(err) => setError({ username, message: err instanceof Error ? err.message : String(err) }),
		);
	}, [username]);

	if (error?.username === username) return <p className="mt-16 text-center text-pink">{error.message}</p>;
	const data = profile?.username === username ? profile.data : null;
	if (!data) return <Loader2 size={28} className="mx-auto mt-16 animate-spin text-white/50" />;
	const cover = (songId: string) => hasCover(songs.find((s) => s.id === songId));

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6">
			<div className="flex flex-wrap items-center gap-4">
				<Avatar account={data.user} size={72} className="ring-2 ring-white/20" />
				<div className="min-w-0 flex-1">
					<h1 className="truncate text-4xl">{data.user.displayName}</h1>
					<p className="text-white/60">
						@{data.user.username} · {data.friendsCount} {data.friendsCount === 1 ? "friend" : "friends"}
					</p>
				</div>
				<RelationButton
					userId={data.user.id}
					relation={data.relation}
					onChange={() => getProfile(username).then((next) => setProfile({ username, data: next }), () => {})}
				/>
			</div>

			<div className="grid gap-6 md:grid-cols-[1fr_2fr]">
				<section className="flex flex-col gap-2">
					<h2 className="font-sans text-base font-semibold">Favorite songs</h2>
					<div className={box}>
						{data.favorites.length === 0 ? (
							<p className={empty}>No favourites yet.</p>
						) : (
							<ul>
								{data.favorites.map((id, i) => {
									const song = songs.find((s) => s.id === id);
									return song && <SongRow key={id} song={{ songId: id, title: song.title, artist: song.artist }} hasCover={cover(id)} index={i} />;
								})}
							</ul>
						)}
					</div>
				</section>
				<section className="flex flex-col gap-2">
					<h2 className="font-sans text-base font-semibold">Recent activity</h2>
					<div className={box}>
						{data.recent === null ? (
							<p className={`${empty} flex items-center gap-2`}>
								<Lock size={14} /> Only friends can see recent songs.
							</p>
						) : data.recent.length === 0 ? (
							<p className={empty}>No songs yet.</p>
						) : (
							<ul>
								{data.recent.map((entry, i) => (
									<SongRow key={`${entry.songId}-${entry.at}`} song={entry} hasCover={cover(entry.songId)} index={i}>
										<div className="text-right">
											{!data.scoresHidden && <p className="font-display text-2xl text-brand tabular-nums">{entry.score}</p>}
											<p className="text-xs text-white/50">
												{entry.party} · {new Date(entry.at).toLocaleDateString()}
											</p>
										</div>
									</SongRow>
								))}
							</ul>
						)}
						{data.recent && data.scoresHidden && (
							<p className="flex items-center gap-2 p-2 text-sm text-white/50">
								<Lock size={14} /> Scores are private.
							</p>
						)}
					</div>
				</section>
			</div>
		</main>
	);
}
