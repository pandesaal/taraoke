// Add friend / Requested / Accept / Friends, depending on how you're related.
import { useState } from "react";
import { Check, Clock, UserPlus, X } from "lucide-react";
import type { Relation } from "../../../shared/accounts";
import { primaryButton, secondaryButton } from "../../components/styles";
import { acceptRequest, removeFriend, sendRequest } from "./friendsApi";

const small = "px-3 py-1.5 text-sm";

export function RelationButton({
	userId,
	relation,
	onChange,
}: {
	userId: string;
	relation: Relation;
	onChange: (relation: Relation) => void;
}) {
	const [busy, setBusy] = useState(false);
	const run = (action: (id: string) => Promise<Relation>) => async () => {
		setBusy(true);
		try {
			onChange(await action(userId));
		} finally {
			setBusy(false);
		}
	};

	if (relation === "self") return null;
	if (relation === "none")
		return (
			<button type="button" disabled={busy} onClick={run(sendRequest)} className={`${primaryButton} ${small}`}>
				<UserPlus size={14} /> Add friend
			</button>
		);
	if (relation === "outgoing")
		return (
			<button type="button" disabled={busy} onClick={run(removeFriend)} title="Cancel request" className={`${secondaryButton} ${small}`}>
				<Clock size={14} /> Requested
			</button>
		);
	if (relation === "incoming")
		return (
			<span className="flex gap-2">
				<button type="button" disabled={busy} onClick={run(acceptRequest)} className={`${primaryButton} ${small}`}>
					<Check size={14} /> Accept
				</button>
				<button type="button" disabled={busy} onClick={run(removeFriend)} aria-label="Decline" className={`${secondaryButton} ${small}`}>
					<X size={14} />
				</button>
			</span>
		);
	return (
		<button
			type="button"
			disabled={busy}
			onClick={() => confirm("Remove this friend?") && void run(removeFriend)()}
			className={`${secondaryButton} ${small}`}>
			<Check size={14} /> Friends
		</button>
	);
}
