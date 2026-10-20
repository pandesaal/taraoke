import { Outlet, ScrollRestoration } from "react-router";

/** Wraps every page. */
export function RootLayout() {
	return (
		<>
			<Outlet />
			{/* New pages start at the top; back and forward return to where you were. */}
			<ScrollRestoration />
		</>
	);
}
