import { Outlet, ScrollRestoration } from "react-router";
import { AccountProvider } from "../features/account/AccountProvider";
import { LobbyProvider } from "../features/lobby/LobbyProvider";
import { SocialProvider } from "../features/social/SocialProvider";
import { InviteToasts } from "../features/social/FriendParties";

/** Wraps every page. The party connection lives here, so it survives moving between pages. */
export function RootLayout() {
	return (
		<AccountProvider>
			<SocialProvider>
				<LobbyProvider>
					<Outlet />
					<InviteToasts />
					{/* New pages start at the top; back and forward return to where you were. */}
					<ScrollRestoration />
				</LobbyProvider>
			</SocialProvider>
		</AccountProvider>
	);
}
