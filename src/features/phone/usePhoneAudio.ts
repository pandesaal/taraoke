// Online parties: this phone plays the backing track itself, in time with the host.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Playback } from "../../../shared/events";
import { applyBgmEffects, unlockBgm } from "../playback/bgmEffects";

const CHECK_MS = 100;
const IN_SYNC_MS = 40;
// Further off than this, it jumps instead of catching up.
const SEEK_MS = 250;
// Small speed changes to catch up are barely heard.
const MAX_NUDGE = 0.05;
const VOLUME_KEY = "taraoke.myVolume";

function savedVolume() {
	try {
		const value = Number(localStorage.getItem(VOLUME_KEY));
		return localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
	} catch {
		return 1;
	}
}

export function usePhoneAudio({
	enabled,
	playback,
	getTimeMs,
	shift,
	partyVolume,
}: {
	enabled: boolean;
	playback: Playback | null;
	getTimeMs: () => number;
	/** Semitones, from the party's key settings. */
	shift: number;
	partyVolume: number;
}) {
	const audioRef = useRef<HTMLAudioElement>(null);
	const [deviceVolume, setVolume] = useState(savedVolume);
	const [blocked, setBlocked] = useState(false);
	const playing = enabled && playback?.status === "playing";
	const rate = playback?.rate ?? 1;

	const setDeviceVolume = useCallback((value: number) => {
		setVolume(value);
		try {
			localStorage.setItem(VOLUME_KEY, String(value));
		} catch {
			// Not remembered; it still applies now.
		}
	}, []);

	useEffect(() => {
		const audio = audioRef.current;
		if (audio && enabled) applyBgmEffects(audio, shift, partyVolume * deviceVolume);
	}, [enabled, shift, partyVolume, deviceVolume]);

	useEffect(() => {
		const audio = audioRef.current;
		if (!audio) return;
		if (!playing) {
			audio.pause();
			return;
		}
		audio.preservesPitch = true;
		const timer = window.setInterval(() => {
			const timeMs = getTimeMs();
			if (timeMs < 0) return;
			if (audio.paused && !audio.ended)
				audio.play().then(
					() => setBlocked(false),
					(err) => err instanceof DOMException && err.name === "NotAllowedError" && setBlocked(true),
				);
			if (audio.seeking) return;
			const driftMs = audio.currentTime * 1000 - timeMs;
			if (Math.abs(driftMs) > SEEK_MS) audio.currentTime = timeMs / 1000;
			else {
				const nudge = Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, -driftMs / 1000));
				audio.playbackRate = rate * (Math.abs(driftMs) < IN_SYNC_MS ? 1 : 1 + nudge);
			}
		}, CHECK_MS);
		return () => window.clearInterval(timer);
	}, [playing, rate, getTimeMs]);

	/** From a tap: lets the browser play sound. */
	const unlock = useCallback(() => {
		void unlockBgm();
		audioRef.current?.play().then(() => setBlocked(false), () => {});
	}, []);

	return { audioRef, deviceVolume, setDeviceVolume, blocked: playing && blocked, unlock };
}
