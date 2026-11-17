// Preset avatars: the images in src/assets/avatars, or coloured initials until there are any.

export interface AvatarPreset {
	key: string;
	url?: string;
	color?: string;
}

const files = import.meta.glob("../../assets/avatars/*.{png,svg,jpg,jpeg,webp}", {
	eager: true,
	import: "default",
}) as Record<string, string>;

const IMAGES: AvatarPreset[] = Object.entries(files).map(([path, url]) => ({
	key: path.split("/").pop()!.replace(/\.\w+$/, ""),
	url,
}));

const COLORS = ["#fe27d6", "#f67a2b", "#ecf508", "#ff4101", "#2bd8f6", "#7cf62b", "#a56bff", "#fe2e9f"];

export const AVATAR_PRESETS: AvatarPreset[] = IMAGES.length ? IMAGES : COLORS.map((color) => ({ key: color, color }));

/** The preset an account's `avatar` ("preset:<key>") points to, if any. */
export function presetFor(avatar: string | null) {
	return avatar?.startsWith("preset:") ? AVATAR_PRESETS.find((p) => p.key === avatar.slice(7)) : undefined;
}
