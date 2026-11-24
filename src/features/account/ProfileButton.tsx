// Header link to your profile: your picture when signed in, a person icon otherwise.
import { NavLink } from "react-router";
import { UserRound } from "lucide-react";
import { Avatar } from "./Avatar";
import { useAccount } from "./useAccount";
import { Tooltip } from "../../components/Tooltip";

export function ProfileButton({
	to,
	size = 26,
	className = "",
	tooltip = false,
}: {
	to: string;
	size?: number;
	className?: string | ((state: { isActive: boolean }) => string);
	/** An instant tooltip instead of the browser's slow one (the host's header). */
	tooltip?: boolean;
}) {
	const { account } = useAccount();
	const label = account ? "Your profile" : "Sign in";
	const link = (
		<NavLink
			to={to}
			aria-label={account ? `Your profile (${account.displayName})` : "Sign in"}
			title={tooltip ? undefined : label}
			className={className}>
			{account ? <Avatar account={account} size={size} /> : <UserRound size={size - 4} strokeWidth={2.5} />}
		</NavLink>
	);
	return tooltip ? <Tooltip label={label}>{link}</Tooltip> : link;
}
