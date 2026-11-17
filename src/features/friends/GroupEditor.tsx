// Make or edit a group: a name and some friends.
import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { GROUP_NAME_MAX_LENGTH, type FriendGroup, type PublicUser } from "../../../shared/accounts";
import { primaryButton, textField } from "../../components/styles";
import { Modal } from "../lobby/ui";
import { FriendChecklist } from "./FriendChecklist";
import { createGroup, deleteGroup, toggled, updateGroup } from "./friendsApi";

export function GroupEditor({
	group,
	friends,
	onSaved,
	onClose,
}: {
	/** Null for a new group. */
	group: FriendGroup | null;
	friends: PublicUser[];
	onSaved: (groups: FriendGroup[]) => void;
	onClose: () => void;
}) {
	const [name, setName] = useState(group?.name ?? "");
	const [chosen, setChosen] = useState<Set<string>>(new Set(group?.members.map((m) => m.id)));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const run = async (action: () => Promise<FriendGroup[]>) => {
		setBusy(true);
		setError(null);
		try {
			onSaved(await action());
			onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			setBusy(false);
		}
	};
	const save = () =>
		run(() => (group ? updateGroup(group.id, name, [...chosen]) : createGroup(name, [...chosen])));

	return (
		<Modal title={group ? "Edit group" : "New group"} onClose={onClose}>
			<div className="flex flex-col gap-4">
				<input
					value={name}
					onChange={(event) => setName(event.target.value)}
					maxLength={GROUP_NAME_MAX_LENGTH}
					placeholder="Group name, e.g. Barkada"
					aria-label="Group name"
					className={textField}
				/>
				{friends.length === 0 ? (
					<p className="text-white/70">Add some friends first, then put them in a group.</p>
				) : (
					<FriendChecklist friends={friends} chosen={chosen} onToggle={(id) => setChosen((c) => toggled(c, id))} />
				)}
				{error && <p className="text-sm text-pink">{error}</p>}
				<div className="flex items-center justify-between gap-3">
					{group ? (
						<button
							type="button"
							onClick={() => confirm(`Delete "${group.name}"?`) && void run(() => deleteGroup(group.id))}
							className="flex cursor-pointer items-center gap-1 text-sm text-white/60 hover:text-pink">
							<Trash2 size={14} /> Delete group
						</button>
					) : (
						<span />
					)}
					<button type="button" onClick={() => void save()} disabled={busy || !name.trim()} className={primaryButton}>
						{busy && <Loader2 size={16} className="animate-spin" />}
						{group ? "Save group" : "Make group"}
					</button>
				</div>
			</div>
		</Modal>
	);
}
