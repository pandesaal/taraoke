// Friends with checkboxes, for invites and groups (like the "Add friends to party" mockup).
import { Check } from "lucide-react";
import type { PublicUser } from "../../../shared/accounts";
import { Avatar } from "../account/Avatar";

export function FriendChecklist({
	friends,
	chosen,
	onToggle,
}: {
	friends: PublicUser[];
	chosen: ReadonlySet<string>;
	onToggle: (id: string) => void;
}) {
	return (
		<ul className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-2xl bg-ink-700 p-2">
			{friends.map((friend) => {
				const on = chosen.has(friend.id);
				return (
					<li key={friend.id}>
						<button
							type="button"
							onClick={() => onToggle(friend.id)}
							aria-pressed={on}
							className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/5">
							<Avatar account={friend} size={36} />
							<span className="flex-1 truncate">{friend.displayName}</span>
							<span className={`flex size-6 items-center justify-center rounded-md border-2 ${on ? "border-magenta bg-magenta" : "border-pink/60"}`}>
								{on && <Check size={14} strokeWidth={3} />}
							</span>
						</button>
					</li>
				);
			})}
		</ul>
	);
}

