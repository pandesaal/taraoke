// Where a friend-code QR leads: who it is, and a button to send them a request.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Loader2 } from "lucide-react";
import { panel, primaryButton } from "../../components/styles";
import { Avatar } from "../account/Avatar";
import { useAccount } from "../account/useAccount";
import { userByCode, type FoundUser } from "./friendsApi";
import { RelationButton } from "./RelationButton";

export function AddFriendPage() {
	const { code = "" } = useParams();
	const { account } = useAccount();
	const [found, setFound] = useState<{ code: string; user: FoundUser | null } | null>(null);
	// Re-checked once signed in, so the button reflects the relation.
	const accountId = account?.id;

	useEffect(() => {
		userByCode(code).then(
			(user) => setFound({ code, user }),
			() => setFound({ code, user: null }),
		);
	}, [code, accountId]);

	const result = found?.code === code ? found : null;
	if (!result || account === undefined) return <Loader2 size={28} className="mx-auto mt-16 animate-spin text-white/50" />;
	if (!result.user) return <p className="mt-16 text-center text-pink">No one has the friend code {code}.</p>;
	const user = result.user;

	return (
		<main className="mx-auto flex max-w-md flex-col items-center gap-5 px-4 py-16 text-center">
			<div className={`${panel} flex w-full flex-col items-center gap-3 p-8`}>
				<Avatar account={user} size={88} />
				<h1 className="text-4xl">{user.displayName}</h1>
				<p className="text-white/60">@{user.username}</p>
				{account ? (
					<RelationButton
						userId={user.id}
						relation={user.relation}
						onChange={(relation) => setFound({ code, user: { ...user, relation } })}
					/>
				) : (
					<Link to="/account" state={{ back: `/add/${code}` }} className={primaryButton}>
						Sign in to add {user.displayName}
					</Link>
				)}
			</div>
		</main>
	);
}
