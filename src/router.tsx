// The app's pages.
import { createBrowserRouter, Navigate } from "react-router";
import { NotFoundPage } from "./components/NotFoundPage";
import { RootLayout } from "./components/RootLayout";
import { SiteLayout } from "./components/SiteLayout";
import { Splash } from "./components/Splash";
import { CreatePartyPage } from "./features/lobby/CreatePartyPage";
import { JoinPage } from "./features/lobby/JoinPage";
import { StartPage } from "./features/lobby/StartPage";
import { PitchPage } from "./features/pitch/PitchPage";

export const router = createBrowserRouter([
	{
		path: "/",
		Component: RootLayout,
		// Only shown on the very first load, while a lazily loaded page's code downloads.
		HydrateFallback: Splash,
		children: [
			// "How will you be playing?" (or straight on to the role picked last time).
			{ index: true, Component: StartPage },

			// Host Display: create a party, then run it.
			{ path: "host", Component: CreatePartyPage },
			{
				path: "host/party",
				// The stage pulls in the note extraction for outdated songs, which is large.
				lazy: async () => ({ Component: (await import("./features/host/HostParty")).HostParty }),
				children: [
					// The stage itself; the layout shows it on this route.
					{ index: true, element: null },
					{ path: "discover", lazy: async () => ({ Component: (await import("./features/host/HostPages")).HostDiscover }) },
					{ path: "queue", lazy: async () => ({ Component: (await import("./features/host/HostPages")).HostQueue }) },
					{ path: "settings", lazy: async () => ({ Component: (await import("./features/host/HostPages")).HostSettings }) },
					{ path: "audio", lazy: async () => ({ Component: (await import("./features/host/HostPages")).HostAudio }) },
					{ path: "highlights", lazy: async () => ({ Component: (await import("./features/highlights/PartyHighlightsPage")).PartyHighlightsPage }) },
					{ path: "account", lazy: async () => ({ Component: (await import("./features/account/SignInPage")).SignInPage }) },
					{ path: "profile", lazy: async () => ({ Component: (await import("./features/account/ProfilePage")).ProfilePage }) },
					{ path: "profile/edit", lazy: async () => ({ Component: (await import("./features/account/EditProfilePage")).EditProfilePage }) },
					{ path: "friends", lazy: async () => ({ Component: (await import("./features/friends/FriendsPage")).FriendsPage }) },
					{ path: "premium", lazy: async () => ({ Component: (await import("./features/account/PremiumPage")).PremiumPage }) },
					{ path: "u/:username", lazy: async () => ({ Component: (await import("./features/friends/UserProfilePage")).UserProfilePage }) },
				],
			},

			// Pocket Mic: join (from the QR code, /join/:pin), then sing.
			{ path: "join", Component: JoinPage },
			{ path: "join/:pin", Component: JoinPage },
			{
				path: "party",
				lazy: async () => ({ Component: (await import("./features/phone/PhoneParty")).PhoneParty }),
				children: [
					{ index: true, lazy: async () => ({ Component: (await import("./features/phone/MicPage")).MicPage }) },
					{ path: "discover", lazy: async () => ({ Component: (await import("./features/phone/PhoneParty")).PhoneDiscover }) },
					{ path: "queue", lazy: async () => ({ Component: (await import("./features/phone/PhoneParty")).PhoneQueue }) },
					{ path: "audio", lazy: async () => ({ Component: (await import("./features/phone/PhoneParty")).PhoneAudio }) },
					{ path: "highlights", lazy: async () => ({ Component: (await import("./features/highlights/PartyHighlightsPage")).PartyHighlightsPage }) },
					{ path: "account", lazy: async () => ({ Component: (await import("./features/account/SignInPage")).SignInPage }) },
					{ path: "profile", lazy: async () => ({ Component: (await import("./features/account/ProfilePage")).ProfilePage }) },
					{ path: "profile/edit", lazy: async () => ({ Component: (await import("./features/account/EditProfilePage")).EditProfilePage }) },
					{ path: "friends", lazy: async () => ({ Component: (await import("./features/friends/FriendsPage")).FriendsPage }) },
					{ path: "premium", lazy: async () => ({ Component: (await import("./features/account/PremiumPage")).PremiumPage }) },
					{ path: "u/:username", lazy: async () => ({ Component: (await import("./features/friends/UserProfilePage")).UserProfilePage }) },
				],
			},

			// Solo: the songbook and stage on one device, plus adding songs.
			{
				path: "solo",
				Component: SiteLayout,
				children: [
					// Lazy-loaded: these pages pull in the large processing pipeline.
					{
						index: true,
						lazy: async () => ({ Component: (await import("./features/songbook/SongbookPage")).SongbookPage }),
					},
					// Dev only (see lib/songAdmin.ts); checked inline so production builds leave the page out.
					...(import.meta.env.DEV
						? [
								{
									path: "upload",
									lazy: async () => ({ Component: (await import("./features/extraction/UploadPage")).UploadPage }),
								},
							]
						: []),
					{ path: "pitch", Component: PitchPage },
				],
			},

			// Accounts, outside a party.
			{
				Component: SiteLayout,
				children: [
					{ path: "account", lazy: async () => ({ Component: (await import("./features/account/SignInPage")).SignInPage }) },
					{ path: "profile", lazy: async () => ({ Component: (await import("./features/account/ProfilePage")).ProfilePage }) },
					{ path: "profile/edit", lazy: async () => ({ Component: (await import("./features/account/EditProfilePage")).EditProfilePage }) },
					{ path: "friends", lazy: async () => ({ Component: (await import("./features/friends/FriendsPage")).FriendsPage }) },
					{ path: "premium", lazy: async () => ({ Component: (await import("./features/account/PremiumPage")).PremiumPage }) },
					{ path: "u/:username", lazy: async () => ({ Component: (await import("./features/friends/UserProfilePage")).UserProfilePage }) },
					{ path: "add/:code", lazy: async () => ({ Component: (await import("./features/friends/AddFriendPage")).AddFriendPage }) },
				],
			},

			// Where these pages used to be, so old links and bookmarks still work.
			{ path: "songbook", element: <Navigate to="/solo" replace /> },
			...(import.meta.env.DEV ? [{ path: "upload", element: <Navigate to="/solo/upload" replace /> }] : []),
			{ path: "pitch", element: <Navigate to="/solo/pitch" replace /> },

			// Any other URL, with the site navigation so there's a way out.
			{ Component: SiteLayout, children: [{ path: "*", Component: NotFoundPage }] },
		],
	},
]);
