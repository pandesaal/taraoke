import { lazy, Suspense } from "react";
import { AppHeader } from "./components/AppHeader";
import { Splash } from "./components/Splash";
import { PitchMeter } from "./features/pitch/PitchMeter";
import { KaraokeStage } from "./features/stage/KaraokeStage";
import { placeholderSong } from "./songs/song";

// Loaded on demand: the processing pipeline is large and only admins need it.
const UploadPage = lazy(() =>
	import("./features/extraction/UploadPage").then((module) => ({ default: module.UploadPage })),
);

const SongbookPage = lazy(() =>
	import("./features/songbook/SongbookPage").then((module) => ({ default: module.SongbookPage })),
);

// Minimal path-based routing. Swap for a router library once there are more pages.
function App() {
	if (window.location.pathname === "/upload") {
		return (
			<Suspense fallback={<Splash />}>
				<UploadPage />
			</Suspense>
		);
	}

	if (window.location.pathname === "/songbook") {
		return (
			<Suspense fallback={<Splash />}>
				<SongbookPage />
			</Suspense>
		);
	}

	if (window.location.pathname === "/pitch") {
		return (
			<div className="min-h-svh">
				<AppHeader />
				<main className="mx-auto flex max-w-6xl flex-col items-center gap-8 px-4 py-12 sm:px-6 md:py-16">
					<header className="text-center">
						<h1 className="text-5xl md:text-6xl">Pitch check</h1>
						<p className="mt-2 text-lg text-white/60">Sing a note to see how close you are to it.</p>
					</header>
					<PitchMeter />
				</main>
			</div>
		);
	}

	return <KaraokeStage song={placeholderSong} />;
}

export default App;
