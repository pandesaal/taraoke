import logo from "../assets/logo.png";

/** Full-screen logo shown while a page loads, like the Loading Page in the designs. */
export function Splash({ message = "Getting started…" }: { message?: string }) {
	return (
		<div className="flex min-h-svh flex-col items-center justify-center gap-5 bg-ink">
			<img
				src={logo}
				alt="Tara-oke"
				className="size-32 animate-pulse rounded-[2rem] shadow-2xl shadow-pink/30"
			/>
			<p className="text-lg text-white/80">{message}</p>
		</div>
	);
}
