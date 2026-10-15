import { lazy, Suspense } from "react";
import BackButton from "./components/BackButton";
import { PitchMeter } from "./features/pitch/PitchMeter";
import { KaraokeStage } from "./features/stage/KaraokeStage";
import { placeholderSong } from "./songs/song";

// Loaded on demand: the processing pipeline is large and only admins need it.
const UploadPage = lazy(() =>
	import("./features/extraction/UploadPage").then((module) => ({ default: module.UploadPage })),
);

// Minimal path-based routing. Swap for a router library once there are more pages.
function App() {
	if (window.location.pathname === "/upload") {
		return (
			<Suspense>
				<UploadPage />
			</Suspense>
		);
	}

	if (window.location.pathname === "/pitch") {
		return (
			<main className="relative flex min-h-svh flex-col items-center justify-center gap-6 px-4 py-20">
				<BackButton onExit={() => (window.location.href = "/")} />
				<h1 className="text-4xl font-medium tracking-tight md:text-6xl">Pitch detector</h1>
				<PitchMeter />
			</main>
		);
	}

	return <KaraokeStage song={placeholderSong} />;
}

export default App;
