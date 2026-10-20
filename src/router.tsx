// The app's pages. Navigation happens in the browser (no full page reloads), so
// the header stays put and pages switch instantly once their code has loaded.
import { createBrowserRouter, Navigate } from "react-router";
import { NotFoundPage } from "./components/NotFoundPage";
import { RootLayout } from "./components/RootLayout";
import { SiteLayout } from "./components/SiteLayout";
import { Splash } from "./components/Splash";
import { PitchPage } from "./features/pitch/PitchPage";

export const router = createBrowserRouter([
	{
		path: "/",
		Component: RootLayout,
		// Only shown on the very first load, while a lazily loaded page's code downloads.
		// Later navigations keep the current page on screen until the next one is ready.
		HydrateFallback: Splash,
		children: [
			{
				Component: SiteLayout,
				children: [
					// The songbook and upload pages pull in the processing pipeline, which is
					// large, so their code is only downloaded when they're first opened.
					// The songbook is the home page; songs are sung from there.
					{
						index: true,
						lazy: async () => ({ Component: (await import("./features/songbook/SongbookPage")).SongbookPage }),
					},
					// Where the songbook used to be, so old links and bookmarks still work.
					{ path: "songbook", element: <Navigate to="/" replace /> },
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
