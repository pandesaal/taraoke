// Placeholder songs for demos, so the songbook has enough songs to scroll
// through. Only shown in the list: they have no files, so they can't be played.
// Remove them by emptying DEMO_SONGS.
import type { StoredSong } from "./library";

const DEMO_SONGS: [title: string, artist: string][] = [
	["Bohemian Rhapsody", "Queen"],
	["Don't Stop Believin'", "Journey"],
	["Livin' on a Prayer", "Bon Jovi"],
	["I Will Survive", "Gloria Gaynor"],
	["Dancing Queen", "ABBA"],
	["Sweet Caroline", "Neil Diamond"],
	["Total Eclipse of the Heart", "Bonnie Tyler"],
	["Like a Prayer", "Madonna"],
	["Billie Jean", "Michael Jackson"],
	["I Wanna Dance with Somebody", "Whitney Houston"],
	["Africa", "Toto"],
	["Take On Me", "a-ha"],
	["Wonderwall", "Oasis"],
	["Mr. Brightside", "The Killers"],
	["Hey Jude", "The Beatles"],
	["Let It Be", "The Beatles"],
	["My Way", "Frank Sinatra"],
	["Fly Me to the Moon", "Frank Sinatra"],
	["Rolling in the Deep", "Adele"],
	["Someone Like You", "Adele"],
	["Shallow", "Lady Gaga & Bradley Cooper"],
	["Bad Romance", "Lady Gaga"],
	["Shake It Off", "Taylor Swift"],
	["Love Story", "Taylor Swift"],
	["Uptown Funk", "Mark Ronson ft. Bruno Mars"],
	["Just the Way You Are", "Bruno Mars"],
	["Perfect", "Ed Sheeran"],
	["Thinking Out Loud", "Ed Sheeran"],
	["Halo", "Beyoncé"],
	["Toxic", "Britney Spears"],
	["...Baby One More Time", "Britney Spears"],
	["I Want It That Way", "Backstreet Boys"],
	["Bye Bye Bye", "*NSYNC"],
	["Wannabe", "Spice Girls"],
	["Girls Just Want to Have Fun", "Cyndi Lauper"],
	["Purple Rain", "Prince"],
	["Hotel California", "Eagles"],
	["Piano Man", "Billy Joel"],
	["Zombie", "The Cranberries"],
	["Creep", "Radiohead"],
	["Since U Been Gone", "Kelly Clarkson"],
	["Drivers License", "Olivia Rodrigo"],
	["Flowers", "Miley Cyrus"],
	["Dynamite", "BTS"],
	["Bakit Ngayon Ka Lang", "Ogie Alcasid"],
	["Narda", "Kamikazee"],
	["Buwan", "Juan Karlos"],
	["Mundo", "IV of Spades"],
	["With a Smile", "Eraserheads"],
	["Ang Huling El Bimbo", "Eraserheads"],
];

const DEMO_PREFIX = "demo-";

export const demoSongs: StoredSong[] = DEMO_SONGS.map(([title, artist], index) => ({
	id: `${DEMO_PREFIX}${index}`,
	title,
	artist,
	createdAt: Date.UTC(2026, 9, 1) - index * 86_400_000,
	lrc: "",
	videoType: "",
	videoName: "",
	files: ["video", "bgm", "vocals"],
}));

export const isDemoSong = (song: StoredSong) => song.id.startsWith(DEMO_PREFIX);
