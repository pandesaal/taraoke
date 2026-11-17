// Header link to your profile: your picture when signed in, a person icon otherwise.
import { NavLink } from "react-router";
import { UserRound } from "lucide-react";
import { Avatar } from "./Avatar";
import { useAccount } from "./useAccount";

export function ProfileButton({
	to,
	size = 26,
	className = "",
}: {
	to: string;
	size?: number;
	className?: string | ((state: { isActive: boolean }) => string);
}) {
	const { account } = useAccount();
	return (
		<NavLink
			to={to}
			aria-label={account ? `Your profile (${account.displayName})` : "Sign in"}
			title={account ? "Your profile" : "Sign in"}
			className={className}>
			{account ? <Avatar account={account} size={size} /> : <UserRound size={size - 4} strokeWidth={2.5} />}
		</NavLink>
	);
}
