// A song's language, guessed from common words in its lyrics. Taglish goes by whichever is used more.

export const SONG_LANGUAGES = ["en", "fil"] as const;
export type SongLanguage = (typeof SONG_LANGUAGES)[number];

export const LANGUAGE_NAMES: Record<SongLanguage, string> = { en: "English", fil: "Filipino" };

const FILIPINO = new Set(
	"ang ng mga sa na pa ko mo ka ako ikaw siya kita tayo kami natin ating aking akin iyong hindi lang ba ay at kung para naman din rin nga yung ito iyan wala sana kahit bakit paano ngayon lahat nang pag mahal puso kay niya nila ninyo dito diyan doon talaga muna parang".split(" "),
);
const ENGLISH = new Set(
	"the and you i to a of my me in is it that on your for with we be all so but what this when can don't just know oh are was it's i'm you're never there they she he her his our from like no not do got if".split(" "),
);

export function guessLanguage(lrc: string): SongLanguage {
	let filipino = 0;
	let english = 0;
	for (const word of lrc.replace(/\[[^\]]*\]/g, " ").toLowerCase().split(/[^\p{L}']+/u)) {
		if (FILIPINO.has(word)) filipino++;
		else if (ENGLISH.has(word)) english++;
	}
	return filipino > english ? "fil" : "en";
}
