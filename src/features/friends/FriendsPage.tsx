// Friends: your list, requests, search by username and add by friend code.
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { QRCodeSVG } from "qrcode.react";
import { Loader2, PartyPopper, Plus, Search } from "lucide-react";
import { GroupEditor } from "./GroupEditor";
import { useLobby } from "../lobby/useLobby";
import { InviteFriendsModal } from "../social/InviteFriendsModal";
import { FREE_GROUPS, type FriendGroup, type FriendsList, type PublicUser } from "../../../shared/accounts";
import { PremiumPopup } from "../lobby/ui";
import { primaryButton, secondaryButton, textField } from "../../components/styles";
import { Avatar } from "../account/Avatar";
import { useAccount } from "../account/useAccount";
import { friendCodeUrl, getFriends, getGroups, searchUsers, userByCode, type FoundUser } from "./friendsApi";
import { RelationButton } from "./RelationButton";

const SEARCH_DELAY_MS = 300;
const card = "rounded-2xl bg-ink-700 p-4";

/** A person, linking to their profile. */
export function UserRow({ user, children }: { user: PublicUser; children?: ReactNode }) {
	return (
		<li className="flex items-center gap-3 py-2">
			<Link to={`../u/${user.username}`} relative="path" className="flex min-w-0 flex-1 items-center gap-3 hover:underline">
				<Avatar account={user} size={40} />
				<span className="min-w-0">
					<span className="block truncate">{user.displayName}</span>
					<span className="block truncate text-sm text-white/50">@{user.username}</span>
				</span>
			</Link>
			{children}
		</li>
	);
}

export function FriendsPage() {
	const { account } = useAccount();
	const { room, me } = useLobby();
	const [inviting, setInviting] = useState(false);
	const [list, setList] = useState<FriendsList | null>(null);
	const [query, setQuery] = useState("");
	const [found, setFound] = useState<FoundUser[] | null>(null);
	const [showRequests, setShowRequests] = useState(false);
	const [code, setCode] = useState("");
	const [byCode, setByCode] = useState<FoundUser | null>(null);
	const [codeError, setCodeError] = useState<string | null>(null);
	const [groups, setGroups] = useState<FriendGroup[]>([]);
	// The group being edited: an existing one, "new", or none.
	const [editing, setEditing] = useState<FriendGroup | "new" | null>(null);
	const [paywall, setPaywall] = useState(false);

	const refresh = useCallback(() => {
		getFriends().then(setList, () => setList({ friends: [], incoming: [], outgoing: [] }));
		getGroups().then(setGroups, () => {});
	}, []);
	const accountId = account?.id;
	useEffect(() => {
		if (accountId) refresh();
	}, [accountId, refresh]);

	useEffect(() => {
		const text = query.trim();
		if (text.length < 2) return;
		const timer = window.setTimeout(() => searchUsers(text).then(setFound, () => setFound([])), SEARCH_DELAY_MS);
		return () => window.clearTimeout(timer);
	}, [query]);

	if (account === undefined) return <Loader2 size={28} className="mx-auto mt-16 animate-spin text-white/50" />;
	if (!account)
		return (
			<main className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center">
				<h1 className="text-5xl">Friends</h1>
				<p className="text-white/70">Sign in to add friends and join their parties.</p>
				<Link to="../account" relative="path" className={primaryButton}>
					Sign in
				</Link>
			</main>
		);

	const lookUp = async (event: FormEvent) => {
		event.preventDefault();
		setCodeError(null);
		setByCode(null);
		try {
			setByCode(await userByCode(code));
		} catch (err) {
			setCodeError(err instanceof Error ? err.message : String(err));
		}
	};
	// After a request is sent or answered: update that row and the lists.
	const changed = (update: (relation: FoundUser["relation"]) => void) => (relation: FoundUser["relation"]) => {
		update(relation);
		refresh();
	};
	const searching = query.trim().length >= 2;
	const requests = (list?.incoming.length ?? 0) + (list?.outgoing.length ?? 0);

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
			<div className="flex flex-wrap items-center gap-4">
				<h1 className="text-5xl">Friends</h1>
				<label className="relative w-full max-w-xs flex-1">
					<Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink/50" />
					<input
						type="search"
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Search by username or name"
						aria-label="Search people"
						className={`${textField} py-1.5 pl-10`}
					/>
				</label>
				<button
					type="button"
					onClick={() => setShowRequests((open) => !open)}
					aria-expanded={showRequests}
					className={`${primaryButton} ml-auto bg-pink px-4 py-1.5 text-sm`}>
					Friend requests{list?.incoming.length ? ` (${list.incoming.length})` : ""}
				</button>
			</div>

			{searching && (
				<section className={card}>
					<h2 className="mb-1 font-sans text-base font-semibold">People</h2>
					{found === null ? (
						<Loader2 size={20} className="animate-spin text-white/50" />
					) : found.length === 0 ? (
						<p className="text-white/50">No one matches "{query.trim()}".</p>
					) : (
						<ul>
							{found.map((user) => (
								<UserRow key={user.id} user={user}>
									<RelationButton
										userId={user.id}
										relation={user.relation}
										onChange={changed((relation) =>
											setFound((all) => all?.map((u) => (u.id === user.id ? { ...u, relation } : u)) ?? null),
										)}
									/>
								</UserRow>
							))}
						</ul>
					)}
				</section>
			)}

			{showRequests && (
				<section className={card}>
					<h2 className="font-sans text-base font-semibold">Friend requests</h2>
					{requests === 0 && <p className="py-2 text-white/50">No requests right now.</p>}
					<ul>
						{list?.incoming.map((user) => (
							<UserRow key={user.id} user={user}>
								<RelationButton userId={user.id} relation="incoming" onChange={() => refresh()} />
							</UserRow>
						))}
						{list?.outgoing.map((user) => (
							<UserRow key={user.id} user={user}>
								<RelationButton userId={user.id} relation="outgoing" onChange={() => refresh()} />
							</UserRow>
						))}
					</ul>
				</section>
			)}

			<section className="flex flex-col gap-2">
				<div className="flex items-center justify-between gap-3">
					<h2 className="font-sans text-base font-semibold">Groups</h2>
					<button
						type="button"
						onClick={() => (!account.premium && groups.length >= FREE_GROUPS ? setPaywall(true) : setEditing("new"))}
						className={`${secondaryButton} px-3 py-1 text-sm`}>
						<Plus size={14} /> New group
					</button>
				</div>
				{groups.length === 0 ? (
					<p className="text-sm text-white/50">Put friends in a group to invite them all at once when you host.</p>
				) : (
					<ul className="flex flex-wrap gap-2">
						{groups.map((group) => (
							<li key={group.id}>
								<button
									type="button"
									onClick={() => setEditing(group)}
									className="flex cursor-pointer items-center gap-2 rounded-full bg-ink-700 py-1.5 pr-4 pl-1.5 hover:bg-ink-600">
									<span className="flex -space-x-2">
										{group.members.slice(0, 4).map((m) => (
											<Avatar key={m.id} account={m} size={26} className="ring-2 ring-ink-700" />
										))}
									</span>
									<span className="font-semibold">{group.name}</span>
									<span className="text-sm text-white/50">{group.members.length}</span>
								</button>
							</li>
						))}
					</ul>
				)}
			</section>
			{paywall && (
				<PremiumPopup feature="More than one group" to="../premium" onClose={() => setPaywall(false)} />
			)}
			{editing && (
				<GroupEditor
					group={editing === "new" ? null : editing}
					friends={list?.friends ?? []}
					onSaved={setGroups}
					onClose={() => setEditing(null)}
				/>
			)}

			<div className="grid gap-6 md:grid-cols-[2fr_1fr]">
				<section className={card}>
					{list === null ? (
						<Loader2 size={20} className="animate-spin text-white/50" />
					) : list.friends.length === 0 ? (
						<p className="p-2 text-white/50">No friends yet. Search for someone, or share your friend code.</p>
					) : (
						<ul className="grid gap-x-6 sm:grid-cols-2">
							{list.friends.map((user) => (
								<UserRow key={user.id} user={user} />
							))}
						</ul>
					)}
				</section>

				<section className={`${card} flex flex-col items-center gap-3 text-center`}>
					<h2 className="font-sans text-base font-semibold">Your friend code</h2>
					<div className="rounded-xl bg-white p-2">
						<QRCodeSVG value={friendCodeUrl(account.friendCode)} size={128} marginSize={0} title="Your friend code" />
					</div>
					<p className="font-mono text-2xl tracking-widest">{account.friendCode}</p>
					<form onSubmit={(event) => void lookUp(event)} className="flex w-full gap-2">
						<input
							value={code}
							onChange={(event) => setCode(event.target.value.toUpperCase())}
							placeholder="Their code"
							aria-label="Friend code"
							maxLength={8}
							className={`${textField} py-1.5 font-mono tracking-widest`}
						/>
						<button type="submit" disabled={code.trim().length !== 8} className={`${primaryButton} px-4 py-1.5 text-sm`}>
							Find
						</button>
					</form>
					{codeError && <p className="text-sm text-pink">{codeError}</p>}
					{byCode && (
						<ul className="w-full text-left">
							<UserRow user={byCode}>
								<RelationButton
									userId={byCode.id}
									relation={byCode.relation}
									onChange={changed((relation) => setByCode({ ...byCode, relation }))}
								/>
							</UserRow>
						</ul>
					)}
				</section>
			</div>

			{/* Like the mockup: hosts can invite friends straight from here. */}
			{room && me?.role === "host" && (
				<>
					<button
						type="button"
						onClick={() => setInviting(true)}
						className="fixed right-6 bottom-28 z-20 flex cursor-pointer flex-col items-center gap-1 text-xs">
						<span className="flex size-14 items-center justify-center rounded-full bg-brand shadow-lg shadow-pink/30">
							<PartyPopper size={26} />
						</span>
						Invite friends to party
					</button>
					{inviting && <InviteFriendsModal pin={room.pin} onClose={() => setInviting(false)} />}
				</>
			)}
		</main>
	);
}
