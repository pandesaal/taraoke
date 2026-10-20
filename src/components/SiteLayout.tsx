import { Outlet } from "react-router";
import { AppHeader } from "./AppHeader";

/** Pages with the site navigation. The header stays put while the page under it changes. */
export function SiteLayout() {
	return (
		<div className="min-h-svh">
			<AppHeader />
			<Outlet />
		</div>
	);
}
