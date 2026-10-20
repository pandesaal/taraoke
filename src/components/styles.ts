// Shared class names for the look from the Figma designs, usable on <button> and <a>.

const pill =
	"inline-flex cursor-pointer items-center justify-center gap-2 rounded-full font-semibold transition disabled:cursor-default disabled:opacity-40";

/** Magenta pill, for the main action on a page ("Create Party", "Share QR Code"). */
export const primaryButton = `${pill} bg-magenta px-6 py-2.5 text-white shadow-lg shadow-magenta/20 hover:bg-magenta-light enabled:active:scale-[0.98]`;

/** Outlined pill, for secondary actions. */
export const secondaryButton = `${pill} border border-white/25 px-5 py-2 text-white/85 hover:border-white hover:text-white`;

/** Round icon button on the orange-to-pink gradient, like the mic button in the nav bar. */
export const brandIconButton =
	"inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-md shadow-pink/30 transition hover:brightness-110 disabled:cursor-default disabled:opacity-40";

/** Round translucent button laid over the video on the stage. */
export const overlayIconButton =
	"cursor-pointer rounded-full bg-ink/70 p-3 text-white/70 backdrop-blur transition hover:bg-ink hover:text-magenta";

/** Raised charcoal panel. */
export const panel = "rounded-3xl bg-ink-700/60 ring-1 ring-white/5";

/** White pill text field, like the song search box. */
export const textField =
	"w-full rounded-full bg-white px-5 py-2.5 text-ink placeholder:text-ink/50 outline-none ring-2 ring-transparent transition focus:ring-magenta disabled:opacity-60";
