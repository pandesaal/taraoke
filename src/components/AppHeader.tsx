import { AudioLines, BookOpen, ListPlus, Mic } from "lucide-react";
import logo from "../assets/logo.png";

const LINKS = [
	{ href: "/", label: "Sing", icon: Mic },
	{ href: "/songbook", label: "Songbook", icon: BookOpen },
	{ href: "/upload", label: "Add a song", icon: ListPlus },
	{ href: "/pitch", label: "Pitch check", icon: AudioLines },
];

/** Top navigation for every page except the karaoke stage, styled after the app's white nav bar. */
export function AppHeader({ className = "" }: { className?: string }) {
	const current = window.location.pathname;
	return (
		<header className={`bg-white text-ink shadow-lg shadow-black/20 ${className}`}>
			<div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
				<a href="/" className="flex items-center gap-3">
					<img src={logo} alt="" className="size-10 rounded-xl" />
					<span className="font-display text-2xl tracking-wide whitespace-nowrap text-brand">Tara-oke</span>
				</a>
				<nav className="ml-auto flex items-center gap-1 sm:gap-2">
					{LINKS.map(({ href, label, icon: Icon }) => {
						const active = current === href;
						return (
							<a
								key={href}
								href={href}
								aria-current={active ? "page" : undefined}
								aria-label={label}
								className={`flex items-center gap-2 rounded-full px-3 py-2 font-semibold transition ${
									active ? "text-magenta" : "text-ink/80 hover:text-ink"
								}`}
							>
								<span
									className={`flex size-8 items-center justify-center rounded-full ${
										active ? "bg-brand text-white shadow-md shadow-pink/30" : "text-orange"
									}`}
								>
									<Icon size={18} strokeWidth={2.5} />
								</span>
								<span className="hidden sm:inline">{label}</span>
							</a>
						);
					})}
				</nav>
			</div>
		</header>
	);
}
