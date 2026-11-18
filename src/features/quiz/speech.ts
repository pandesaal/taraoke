// The browser's speech recognition (Web Speech API), for Guess the Song answers.
import type { SongLanguage } from "../../../shared/language";

interface ResultList {
	length: number;
	[index: number]: { [index: number]: { transcript: string } };
}

interface Recognition {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	onresult: ((event: { results: ResultList }) => void) | null;
	onerror: ((event: { error: string }) => void) | null;
	onend: (() => void) | null;
	start(): void;
	abort(): void;
}

type RecognitionClass = new () => Recognition;
const speech = globalThis as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
const SpeechRecognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;

export const canListen = Boolean(SpeechRecognition);

const SPEECH_LANGS: Record<SongLanguage, string> = { en: "en-US", fil: "fil-PH" };

// Not real failures: nothing heard yet, or we stopped it.
const QUIET_ERRORS = new Set(["no-speech", "aborted"]);

/** Listens until the returned function is called, passing on everything heard so far. */
export function listen(language: SongLanguage, onText: (text: string) => void, onFail: (error: string) => void) {
	if (!SpeechRecognition) {
		onFail("not-supported");
		return () => {};
	}
	const recognition = new SpeechRecognition();
	recognition.lang = SPEECH_LANGS[language];
	recognition.continuous = true;
	recognition.interimResults = true;
	let stopped = false;
	let failed = false;
	// Text from earlier sessions, when the browser stopped on a pause and listening restarted.
	let before = "";
	let current = "";
	const join = (...parts: string[]) => parts.join(" ").replace(/\s+/g, " ").trim();

	recognition.onresult = ({ results }) => {
		current = join(...Array.from({ length: results.length }, (_, i) => results[i][0].transcript));
		onText(join(before, current));
	};
	recognition.onerror = ({ error }) => {
		if (QUIET_ERRORS.has(error)) return;
		failed = true;
		onFail(error);
	};
	recognition.onend = () => {
		if (stopped || failed) return;
		before = join(before, current);
		current = "";
		try {
			recognition.start();
		} catch {
			// Already restarting.
		}
	};
	recognition.start();
	return () => {
		stopped = true;
		recognition.abort();
	};
}
