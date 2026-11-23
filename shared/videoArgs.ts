// FFmpeg arguments for a song's stored video: muted H.264 MP4, which every browser plays.

const MP4 = ["-an", "-movflags", "+faststart"];

/** Keeps the picture as it is, without sound. Also the fallback when it can't be decoded (e.g. AV1 in the browser). */
export const COPY_VIDEO_ARGS = ["-map", "0:v:0", "-c", "copy", ...MP4];

/** Arguments after `-i <input>` and before the output name. H.264 is copied; anything else is re-encoded. */
export function videoEncodeArgs(codec: string | null): string[] {
	if (codec === "h264") return COPY_VIDEO_ARGS;
	return ["-map", "0:v:0", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", ...MP4];
}
