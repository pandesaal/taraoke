import { Outlet, ScrollRestoration } from "react-router";
import { AccountProvider } from "../features/account/AccountProvider";
import { LobbyProvider } from "../features/lobby/LobbyProvider";

/** Wraps every page. The party connection lives here, so it survives moving between pages. */
export function RootLayout() {
	return (
		<AccountProvider>
			<LobbyProvider>
				<Outlet />
				{/* New pages start at the top; back and forward return to where you were. */}
				<ScrollRestoration />
			</LobbyProvider>
		</AccountProvider>
	);
}
