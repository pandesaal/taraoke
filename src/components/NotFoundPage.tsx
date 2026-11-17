import { BookOpen, ListPlus } from "lucide-react";
import { Link, useLocation } from "react-router";
import { primaryButton, secondaryButton } from "./styles";
import { CAN_EDIT_SONGS } from "../lib/songAdmin";

/** Shown for any URL that isn't a page, under the site navigation. */
export function NotFoundPage() {
	const { pathname } = useLocation();
	return (
		<main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-3xl flex-col items-center justify-center gap-6 px-4 py-16 text-center sm:px-6">
			<p className="font-display text-[min(40vw,12rem)] leading-none text-brand">404</p>
			<div>
				<h1 className="text-4xl md:text-5xl">This song isn't in the setlist</h1>
				<p className="mt-3 text-lg text-white/60">
					There's no page at{" "}
					<code className="rounded-lg bg-ink-700 px-2 py-0.5 break-all text-orange">{pathname}</code>. It may
					have moved, or the link has a typo.
				</p>
			</div>
			<div className="flex flex-wrap justify-center gap-3">
				<Link to="/solo" className={`${primaryButton} px-7 py-3`}>
					<BookOpen size={18} />
					Go to the songbook
				</Link>
				{CAN_EDIT_SONGS && (
					<Link to="/solo/upload" className={`${secondaryButton} px-7 py-3`}>
						<ListPlus size={18} />
						Add a song
					</Link>
				)}
			</div>
		</main>
	);
}
