// Playback commands from the Host Display's own controls.
import type { PlaybackCommand } from "../../../shared/events";

const target = new EventTarget();

export function sendHostCommand(command: PlaybackCommand) {
	target.dispatchEvent(new CustomEvent<PlaybackCommand>("command", { detail: command }));
}

export function onHostCommand(listener: (command: PlaybackCommand) => void) {
	const handler = (event: Event) => listener((event as CustomEvent<PlaybackCommand>).detail);
	target.addEventListener("command", handler);
	return () => target.removeEventListener("command", handler);
}

export function sendHostSeek(ms: number) {
	target.dispatchEvent(new CustomEvent<number>("seek", { detail: ms }));
}

export function onHostSeek(listener: (ms: number) => void) {
	const handler = (event: Event) => listener((event as CustomEvent<number>).detail);
	target.addEventListener("seek", handler);
	return () => target.removeEventListener("seek", handler);
}
