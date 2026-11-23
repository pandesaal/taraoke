import { expect, test } from "vitest";
import { COPY_VIDEO_ARGS, videoEncodeArgs } from "./videoArgs.ts";

test("H.264 is copied", () =>
	expect(videoEncodeArgs("h264")).toEqual(["-map", "0:v:0", "-c", "copy", "-an", "-movflags", "+faststart"]));
test("anything else is re-encoded to H.264", () =>
	expect(videoEncodeArgs("hevc")).toEqual([
		"-map", "0:v:0", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
		"-an", "-movflags", "+faststart",
	]));
test("unknown codec is re-encoded", () => expect(videoEncodeArgs(null)).toContain("libx264"));
test("the fallback copies the picture as it is", () =>
	expect(COPY_VIDEO_ARGS).toEqual(["-map", "0:v:0", "-c", "copy", "-an", "-movflags", "+faststart"]));
