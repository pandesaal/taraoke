// Background clips for audio-only songs, kept in the bucket (see scripts/sync-backgrounds.ts).

/** Where the clips are in the bucket, and the index listing them. */
export const BACKGROUNDS_PREFIX = "backgrounds/";
export const BACKGROUNDS_INDEX_KEY = `${BACKGROUNDS_PREFIX}index.json`;

export interface BackgroundClip {
	/** File name in the bucket, e.g. "dancing-cat.mp4". */
	name: string;
	durationMs: number;
	size: number;
	/** Size of the local file it was made from, to tell when that changes. */
	sourceSize: number;
}
