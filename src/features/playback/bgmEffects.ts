// Key change and volume for a backing track <audio> element, via Tone.js.
import * as Tone from "tone";

interface Graph {
	shift: Tone.PitchShift;
	gain: Tone.Gain;
}

// Once routed through Web Audio, an element can't be unrouted, so it stays routed.
const graphs = new WeakMap<HTMLMediaElement, Graph>();

/** Shifts `element` by `semitones` and sets its volume (0 to 1). */
export function applyBgmEffects(element: HTMLMediaElement, semitones: number, volume: number) {
	let graph = graphs.get(element);
	if (!graph && Math.abs(semitones) < 0.01) {
		element.volume = volume;
		return;
	}
	if (!graph) {
		const source = Tone.getContext().createMediaElementSource(element);
		graph = { shift: new Tone.PitchShift({ windowSize: 0.1 }), gain: new Tone.Gain() };
		Tone.connect(source, graph.shift);
		graph.shift.chain(graph.gain, Tone.getDestination());
		element.volume = 1;
		graphs.set(element, graph);
	}
	graph.shift.pitch = semitones;
	graph.gain.gain.value = volume;
}

/** Whether routed audio is silent until a click lets the browser start Web Audio. */
export function bgmNeedsUnlock(element: HTMLMediaElement) {
	return graphs.has(element) && Tone.getContext().state !== "running";
}

/** Starts Web Audio; call from a click. */
export function unlockBgm() {
	return Tone.start().catch(() => {});
}
