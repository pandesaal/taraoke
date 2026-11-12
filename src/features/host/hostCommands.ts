// Playback commands from the Host Display's own controls. They go straight to
// the stage on this page instead of out to the server and back, so pause and
// play react at once. Commands from phones still arrive over the socket.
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
