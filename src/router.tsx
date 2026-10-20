// The app's pages. Navigation happens in the browser (no full page reloads), so
// the header stays put and pages switch instantly once their code has loaded.
import { createBrowserRouter } from "react-router";
import { NotFoundPage } from "./components/NotFoundPage";
import { RootLayout } from "./components/RootLayout";
import { SiteLayout } from "./components/SiteLayout";
import { Splash } from "./components/Splash";
import { PitchPage } from "./features/pitch/PitchPage";
import { KaraokeStage } from "./features/stage/KaraokeStage";
import { placeholderSong } from "./songs/song";

export const router = createBrowserRouter([
	{
		path: "/",
		Component: RootLayout,
		// Only shown on the very first load, while a lazily loaded page's code downloads.
		// Later navigations keep the current page on screen until the next one is ready.
		HydrateFallback: Splash,
		children: [
			// The home page is the karaoke stage, which brings its own navigation.
			{ index: true, element: <KaraokeStage song={placeholderSong} /> },
			{
				Component: SiteLayout,
				children: [
					// The songbook and upload pages pull in the processing pipeline, which is
					// large, so their code is only downloaded when they're first opened.
					{
						path: "songbook",
						lazy: async () => ({ Component: (await import("./features/songbook/SongbookPage")).SongbookPage }),
					},
					{
						path: "upload",
						lazy: async () => ({ Component: (await import("./features/extraction/UploadPage")).UploadPage }),
					},
					{ path: "pitch", Component: PitchPage },
					// Any other URL, with the site navigation so there's a way out.
					{ path: "*", Component: NotFoundPage },
				],
			},
		],
	},
]);
