import type { ReactNode } from "react";
import { Link } from "react-router";
import logo from "../assets/logo.png";

/**
 * White top bar with the logo and app name, for party screens. Tapping the app
 * name goes back to the "How will you be playing?" screen to change the device's role.
 */
export function BrandHeader({ children, homeTo = "/?pick" }: { children?: ReactNode; homeTo?: string }) {
	return (
		<header className="relative z-30 bg-white text-ink shadow-lg shadow-black/20">
			<div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
				<Link to={homeTo} aria-label="Tara-oke: change how this device is used" className="flex items-center gap-3">
					<img src={logo} alt="" className="size-10 rounded-xl" />
					<span className="font-display text-2xl tracking-wide whitespace-nowrap text-brand">Tara-oke</span>
				</Link>
				<div className="ml-auto flex items-center gap-1">{children}</div>
			</div>
		</header>
	);
}
