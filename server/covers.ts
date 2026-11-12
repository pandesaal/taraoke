// Finds a song's album cover on the iTunes Search API (free, no key), the way
// lyrics come from LRCLIB. The image is saved with the song's other files, so
// it's served from this server: the web app is cross-origin isolated (see
// vite.config.ts), which blocks most images loaded straight from other sites.

const API = "https://itunes.apple.com/search";
const TIMEOUT_MS = 10_000;
/** Apple's artwork links name their size; this asks for a sharper copy than the 100px default. */
const SIZE = "600x600bb";
/** The Philippine store first, for OPM; then the US one, which lists the most. */
const STORES = ["PH", "US"];

interface ItunesTrack {
	trackName: string;
	artistName: string;
	collectionName?: string;
	collectionArtistName?: string;
	artworkUrl100?: string;
}

export interface FoundCover {
	image: ArrayBuffer;
	contentType: string;
	/** The album the cover belongs to, for the server log. */
	album: string;
}

/** Removes things like "(Official Music Video)" or "[Lyrics]" from a title. Matches cleanTitle in fetchLyrics.ts. */
function cleanTitle(title: string) {
	return title
		.replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
		.replace(/\b(official|music|lyric|lyrics|video|audio|hd|4k|mv)\b/gi, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** Lowercase letters and digits only, for comparing names loosely ("The Itchyworms" ≈ "itchyworms"). */
function normalize(text: string) {
	return cleanTitle(text)
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/^the\s+/, "")
		.replace(/&/g, "and")
		.replace(/[^a-z0-9]/g, "");
}

const loosely = (a: string, b: string) => a !== "" && b !== "" && (a.includes(b) || b.includes(a));

/** Hits albums and the like reuse a song with someone else's cover, so the artist's own album wins. */
function isCompilation(track: ItunesTrack) {
	return (
		/various/i.test(track.collectionArtistName ?? "") ||
		/\b(hits|greatest|best of|collection|karaoke|playlist|compilation)\b/i.test(track.collectionName ?? "")
	);
}

async function search(term: string, country: string): Promise<ItunesTrack[]> {
	const params = new URLSearchParams({ term, country, media: "music", entity: "song", limit: "15" });
	const response = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!response.ok) throw new Error(`iTunes search failed (${response.status})`);
	const body = (await response.json()) as { results?: ItunesTrack[] };
	return body.results ?? [];
}

function pick(tracks: ItunesTrack[], title: string, artist: string) {
	const wantTitle = normalize(title);
	const wantArtist = normalize(artist);
	const matches = tracks.filter((track) => {
		if (!track.artworkUrl100) return false;
		const gotTitle = normalize(track.trackName);
		// Without an artist, only an exact title is trusted.
		if (!wantArtist) return gotTitle === wantTitle;
		return loosely(gotTitle, wantTitle) && loosely(normalize(track.artistName), wantArtist);
	});
	return matches.find((track) => !isCompilation(track)) ?? matches[0] ?? null;
}

/** The cover for a song, or null when iTunes doesn't have a confident match. */
export async function findCover(title: string, artist: string): Promise<FoundCover | null> {
	const cleaned = cleanTitle(title) || title;
	const term = `${artist} ${cleaned}`.trim();
	for (const country of STORES) {
		const track = pick(await search(term, country), cleaned, artist);
		if (!track?.artworkUrl100) continue;
		const url = track.artworkUrl100.replace(/\d+x\d+bb/, SIZE);
		const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (!response.ok) continue;
		return {
			image: await response.arrayBuffer(),
			contentType: response.headers.get("content-type") ?? "image/jpeg",
			album: track.collectionName ?? "",
		};
	}
	return null;
}
