import logo from "../assets/logo.png";

/** Full-screen logo shown while a page loads, like the app's loading screen. */
export function Splash() {
	return (
		<div className="flex min-h-svh items-center justify-center bg-ink">
			<img
				src={logo}
				alt="Tara-oke"
				className="size-32 animate-pulse rounded-[2rem] shadow-2xl shadow-pink/30"
			/>
		</div>
	);
}
