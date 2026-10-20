import { PitchMeter } from "./PitchMeter";

export function PitchPage() {
	return (
		<main className="mx-auto flex max-w-6xl flex-col items-center gap-8 px-4 py-12 sm:px-6 md:py-16">
			<header className="text-center">
				<h1 className="text-5xl md:text-6xl">Pitch check</h1>
				<p className="mt-2 text-lg text-white/60">Sing a note to see how close you are to it.</p>
			</header>
			<PitchMeter />
		</main>
	);
}
