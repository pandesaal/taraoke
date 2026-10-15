// Turns word-level timestamps from speech recognition into LRC lyrics.
// Used by the transcription endpoint on the server.

export interface TimedWord {
  text: string
  /** Seconds. */
  start: number
  /** Seconds. */
  end: number
}

// A pause longer than this between words starts a new lyric line.
const LINE_PAUSE_SECONDS = 0.6
// Long phrases are split so a line fits on screen, preferably at a comma.
const SPLIT_AT_COMMA_AFTER_WORDS = 5
const MAX_WORDS_PER_LINE = 12
// Gaps longer than this between sung lines get a blank lyric line, so the
// screen clears during instrumental breaks.
const BREAK_SECONDS = 4
// How long a line stays on screen after its last word before a break clears it.
const LINE_HOLD_SECONDS = 1

interface LyricLine {
  start: number
  end: number
  words: string[]
}

export function formatLrcTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds - minutes * 60
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(2).padStart(5, '0')}`
}

function groupIntoLines(words: TimedWord[]): LyricLine[] {
  const lines: LyricLine[] = []
  let line: LyricLine | null = null
  for (const word of words) {
    const text = word.text.trim()
    if (!text) continue
    const previous = line?.words.at(-1) ?? ''
    const startsNewLine =
      !line ||
      word.start - line.end > LINE_PAUSE_SECONDS ||
      /[.!?]$/.test(previous) ||
      (/,$/.test(previous) && line.words.length >= SPLIT_AT_COMMA_AFTER_WORDS) ||
      line.words.length >= MAX_WORDS_PER_LINE
    if (startsNewLine) {
      line = { start: word.start, end: word.end, words: [] }
      lines.push(line)
    }
    line!.words.push(text)
    line!.end = word.end
  }
  return lines
}

export function wordsToLrc(words: TimedWord[]): string {
  const lines = groupIntoLines(words)
  const lrc: string[] = []
  lines.forEach((line, i) => {
    lrc.push(`[${formatLrcTime(line.start)}]${line.words.join(' ')}`)
    const next = lines[i + 1]
    if (!next || next.start - line.end > BREAK_SECONDS) {
      lrc.push(`[${formatLrcTime(line.end + LINE_HOLD_SECONDS)}]`)
    }
  })
  return lrc.join('\n') + '\n'
}
