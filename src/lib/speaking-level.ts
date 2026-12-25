export type Phrase = readonly [talk: number, pause: number, loudness: number]

export type SpeakingScript = {
  phrases: readonly Phrase[]
  cycle: number
  words: readonly string[]
  said: readonly number[]
  clear: number
}

const PHRASES: readonly Phrase[] = [
  [2.4, 0.45, 1],
  [1.3, 0.75, 0.82],
  [3.1, 0.5, 0.95],
  [0.8, 0.35, 0.88],
  [2.2, 1.05, 0.92],
]

export const SPEAKING_CYCLE = PHRASES.reduce((total, [talk, pause]) => total + talk + pause, 0)

const HUM: SpeakingScript = {
  phrases: PHRASES,
  cycle: SPEAKING_CYCLE,
  words: [],
  said: [],
  clear: SPEAKING_CYCLE,
}

const WORD = 0.34
const SHORTEST = 0.7
const COMMA = 0.4
const BREATH = 0.25
const STOP = 0.6
const HOLD = 2.6

const RUN = 6

const CLEAR = 0.45
const LOUDNESS = [1, 0.9, 0.95] as const

export function scriptFor(text?: string): SpeakingScript {
  const words = text?.trim().split(/\s+/).filter(Boolean) ?? []
  if (words.length === 0) return HUM

  const phrases: Phrase[] = []
  const said: number[] = []
  let at = 0
  let run: string[] = []

  const close = (pause: number) => {
    const talk = Math.max(SHORTEST, run.length * WORD)
    run.forEach((_, index) => said.push(at + (index * talk) / run.length))
    phrases.push([talk, pause, LOUDNESS[phrases.length % LOUDNESS.length] ?? 1])
    at += talk + pause
    run = []
  }

  words.forEach((word, index) => {
    run.push(word)
    if (index === words.length - 1) close(HOLD)
    else if (/[.!?؟۔]$/.test(word)) close(STOP)
    else if (/[,;:،؛]$/.test(word)) close(COMMA)
    else if (run.length === RUN) close(BREATH)
  })

  return { phrases, cycle: at, words, said, clear: at - CLEAR }
}

const EDGE = 0.22

const SYLLABLES = 4.2
const WANDER = 0.9

const FLOOR = 0.66

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

const into = (seconds: number, cycle: number) => ((seconds % cycle) + cycle) % cycle

export function speakingLevel(seconds: number, script: SpeakingScript = HUM): number {
  let left = into(seconds, script.cycle)

  for (const [talk, pause, loudness] of script.phrases) {
    if (left < talk) {
      const swell = smooth(Math.min(left, talk - left) / EDGE)

      const phase = Math.PI * SYLLABLES * seconds + WANDER * Math.sin(2 * Math.PI * 0.63 * seconds)
      const syllable = Math.abs(Math.sin(phase)) ** 0.7
      const stress = 0.88 + 0.12 * Math.sin(2 * Math.PI * 0.41 * seconds + 1.3)
      return swell * loudness * stress * (FLOOR + (1 - FLOOR) * syllable)
    }
    left -= talk
    if (left < pause) return 0
    left -= pause
  }
  return 0
}

export function wordsSpoken(seconds: number, script: SpeakingScript): number {
  if (script.words.length === 0) return 0
  const now = into(seconds, script.cycle)
  if (now >= script.clear) return 0
  return script.said.filter((at) => at <= now).length
}
