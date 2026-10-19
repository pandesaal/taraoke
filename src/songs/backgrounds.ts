// Looping background videos for songs that have no video of their own (uploaded
// as audio, like an MP3). Drop .mp4, .webm or .mov files into
// src/assets/backgrounds/ and they're picked up automatically.
const found = import.meta.glob<string>("../assets/backgrounds/*.{mp4,webm,mov,m4v}", {
	eager: true,
	query: "?url",
	import: "default",
});

// Sorted by file name, so a song keeps the same background when files are added.
const backgrounds = Object.keys(found)
	.sort()
	.map((path) => found[path]);

/** A background video for the song, always the same one for the same song. Undefined when there are none. */
export function backgroundFor(songId: string): string | undefined {
	if (backgrounds.length === 0) return undefined;
	let hash = 0;
	for (const char of songId) hash = (hash * 31 + char.charCodeAt(0)) | 0;
	return backgrounds[Math.abs(hash) % backgrounds.length];
}
