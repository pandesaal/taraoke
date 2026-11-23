// A Pocket Mic's singing state, provided by <PhoneSingerProvider>.
import { createContext, useContext } from "react";
import type { Line } from "lrc-file-parser";
import type { Playback, QueueItem, SingerUpdate } from "../../../shared/events";
import type { Song } from "../../songs/song";
import type { MicStatus } from "../pitch/usePitch";
import type { LatencyEstimator } from "../scoring/latency";
import type { PitchTrail } from "../scoring/pitchTrail";
import type { Note } from "../scoring/referenceNotes";
import type { Scorer } from "../scoring/score";
import type { Part } from "../parts/parts";

export interface OtherSinger extends SingerUpdate {
	receivedAt: number;
}

export interface PhoneSinger {
	item: QueueItem | null;
	playback: Playback | null;
	/** The song on stage, once its lyrics and notes have loaded. */
	song: Song | null;
	lines: Line[];
	notes: Note[];
	scorer: Scorer;
	trail: PitchTrail;
	latency: LatencyEstimator;
	/** Who sings each of `lines`, or null if there's no lineup for the song. */
	parts: Part[] | null;
	/** Whether this phone is in the song's lineup (didn't sit it out). */
	inLineup: boolean;
	/** Song time the host is playing now. */
	getTimeMs: () => number;
	/** Song time being heard now, for drawing the singer's pitch against the notes. */
	getHeardMs: () => number;
	/** The octave shift this singer's line is drawn with; the host gets the same one. */
	getOctaveShift: () => number;
	micOn: boolean;
	micStatus: MicStatus;
	toggleMic: () => void;
	/** This singer's score so far. */
	score: number;
	/** Everyone singing this song (including this phone), for the scoreboard. */
	singers: OtherSinger[];
	showScreen: boolean;
	setShowScreen: (show: boolean) => void;
	showVideo: boolean;
	setShowVideo: (show: boolean) => void;
	/** Online party: this phone plays the song itself. */
	online: boolean;
	/** This phone's own volume (0 to 1), on top of the party's. */
	deviceVolume: number;
	setDeviceVolume: (volume: number) => void;
	/** The browser wants a tap before it plays the song. */
	audioBlocked: boolean;
	unlockAudio: () => void;
}

export const PhoneSingerContext = createContext<PhoneSinger | null>(null);

export function usePhoneSinger() {
	const singer = useContext(PhoneSingerContext);
	if (!singer) throw new Error("usePhoneSinger must be used inside <PhoneSingerProvider>");
	return singer;
}
