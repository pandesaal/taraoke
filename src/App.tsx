import { PitchMeter } from "./features/pitch/PitchMeter";
import { KaraokeStage } from "./features/stage/KaraokeStage";
import { placeholderSong } from "./songs/song";

// Minimal path-based routing. Swap for a router library once there are more pages.
function App() {
	if (window.location.pathname === "/pitch") {
		return (
			<main className="flex min-h-svh flex-col items-center justify-center gap-6 px-4 py-8">
				<h1 className="text-4xl font-medium tracking-tight md:text-6xl">Pitch detector</h1>
				<PitchMeter />
				<a href="/" className="text-white/60 underline-offset-4 hover:text-white hover:underline">
					Back to karaoke
				</a>
			</main>
		);
	}

	return <KaraokeStage song={placeholderSong} />;
}

export default App;
