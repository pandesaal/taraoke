import { useEffect, useId, useRef, useState } from "react";
import { AudioLines, BookOpen, Menu, X } from "lucide-react";
import { Link, NavLink } from "react-router";
import logo from "../assets/logo.png";
import { ProfileButton } from "../features/account/ProfileButton";

const LINKS = [
	{ href: "/solo", label: "Songbook", icon: BookOpen },
	// { href: "/solo/upload", label: "Add a song", icon: ListPlus },
	{ href: "/solo/pitch", label: "Pitch check", icon: AudioLines },
];

/** A nav item: orange icon, or the gradient circle when it's the current page. */
function NavItem({ href, label, icon: Icon, onClick }: (typeof LINKS)[number] & { onClick?: () => void }) {
	return (
		<NavLink
			to={href}
			// "/solo" would otherwise count as active on every solo page.
			end
			onClick={onClick}
			className={({ isActive }) =>
				`flex items-center gap-3 rounded-full px-3 py-2 font-semibold transition md:gap-2 ${
					isActive ? "text-magenta" : "text-ink/80 hover:text-ink"
				}`
			}>
			{({ isActive }) => (
				<>
					<span
						className={`flex size-8 items-center justify-center rounded-full ${
							isActive ? "bg-brand text-white shadow-md shadow-pink/30" : "text-orange"
						}`}>
						<Icon size={18} strokeWidth={2.5} />
					</span>
					{label}
				</>
			)}
		</NavLink>
	);
}

/** Top navigation for every page except the karaoke stage, styled after the app's white nav bar. */
export function AppHeader({ className = "" }: { className?: string }) {
	const [open, setOpen] = useState(false);
	const menuId = useId();
	const headerRef = useRef<HTMLElement>(null);

	// Close the menu with Escape or a tap outside it.
	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
		const onPointer = (event: PointerEvent) => {
			if (!headerRef.current?.contains(event.target as Node)) setOpen(false);
		};
		window.addEventListener("keydown", onKey);
		window.addEventListener("pointerdown", onPointer);
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("pointerdown", onPointer);
		};
	}, [open]);

	return (
		<header
			ref={headerRef}
			className={`relative z-30 bg-white text-ink shadow-lg shadow-black/20 ${className}`}>
			<div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
				<Link
					to="/discover"
					aria-label="Tara-oke: choose how to play"
					className="flex items-center gap-3">
					<img src={logo} alt="" className="size-10 rounded-xl" />
					<span className="hidden font-display text-2xl tracking-wide whitespace-nowrap text-brand md:inline">
						Tara-oke
					</span>
				</Link>

				<nav aria-label="Main" className="ml-auto hidden items-center gap-2 md:flex">
					{LINKS.map((link) => (
						<NavItem key={link.href} {...link} />
					))}
				</nav>

				<ProfileButton
					to="/profile"
					size={32}
					className="ml-auto flex size-10 items-center justify-center rounded-full text-orange transition hover:bg-orange/10 md:ml-0"
				/>
				<button
					type="button"
					onClick={() => setOpen((value) => !value)}
					aria-expanded={open}
					aria-controls={menuId}
					aria-label={open ? "Close menu" : "Open menu"}
					className="flex size-10 cursor-pointer items-center justify-center rounded-full text-orange transition hover:bg-orange/10 md:hidden">
					{open ? <X size={24} strokeWidth={2.5} /> : <Menu size={24} strokeWidth={2.5} />}
				</button>
			</div>

			{open && (
				<nav
					id={menuId}
					aria-label="Main"
					className="absolute inset-x-0 top-full flex animate-lyric-in flex-col gap-1 border-t border-ink/10 bg-white px-4 py-3 shadow-xl shadow-black/30 md:hidden">
					{LINKS.map((link) => (
						<NavItem key={link.href} {...link} onClick={() => setOpen(false)} />
					))}
				</nav>
			)}
		</header>
	);
}
