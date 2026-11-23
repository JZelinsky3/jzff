// The narration sets the clock. Every beat's lines are timed at a steady
// speaking pace, every visual cue is pinned to a line or to a word inside one,
// and a beat lasts as long as its words plus a tail. Rewrite a line and the
// picture moves with it, so the script and the video can't drift apart.

/** Words a minute for the voice. Most AI voices read at 150 to 165. */
export const WPM = 155
export const MS_PER_WORD = 60000 / WPM

/** Silence before a beat's first line, between lines, and after the last. */
const LEAD = 500
const GAP = 420
const TAIL = 1100

export type Timed = { lines: string[]; lead?: number; gap?: number; tail?: number; min?: number }

/** "forty-four" is two words to say; a dot-app is three. */
function spoken(line: string): string[] {
  return line
    .replace(/[—–-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/[^\w']/g, ''))
    .filter(Boolean)
}

export type LineTime = { text: string; start: number; end: number; words: string[] }

export function lineTimes(b: Timed): LineTime[] {
  let t = b.lead ?? LEAD
  return b.lines.map((text) => {
    const words = spoken(text)
    // A full stop mid-line is a breath.
    const stops = (text.slice(0, -1).match(/[.:;?!](\s|$)/g) ?? []).length
    const commas = (text.match(/,/g) ?? []).length
    const dur = words.length * MS_PER_WORD + stops * 260 + commas * 110
    const out = { text, start: Math.round(t), end: Math.round(t + dur), words }
    t += dur + (b.gap ?? GAP)
    return out
  })
}

export function beatMs(b: Timed): number {
  const lines = lineTimes(b)
  const end = lines.length ? lines[lines.length - 1].end : 0
  return Math.max(Math.round(end + (b.tail ?? TAIL)), b.min ?? 0)
}

/**
 * A moment in a beat, from the narration:
 *   1200          ms from the start
 *   "2"           when line 2 starts
 *   "2$"          when line 2 ends
 *   "2:titles"    when the first word of line 2 starting "titles" is said
 *   "2:titles+300" and any of these plus or minus a few ms
 */
export type Anchor = number | string

export function at(b: Timed, a: Anchor): number {
  if (typeof a === 'number') return a
  const m = /^(\d+)(\$|:([\w']+))?([+-]\d+)?$/.exec(a)
  if (!m) throw new Error(`bad anchor "${a}"`)
  const lines = lineTimes(b)
  const line = lines[Number(m[1])]
  if (!line) throw new Error(`anchor "${a}": no line ${m[1]}`)
  let t = line.start
  if (m[2] === '$') t = line.end
  else if (m[3]) {
    const want = m[3].toLowerCase()
    const i = line.words.findIndex((w) => w.toLowerCase().startsWith(want))
    if (i < 0) throw new Error(`anchor "${a}": no "${m[3]}" in "${line.text}"`)
    t = line.start + i * MS_PER_WORD
  }
  return Math.round(t + Number(m[4] ?? 0))
}

/** 83500 -> "1:23.5" */
export function clock(ms: number, tenths = true): string {
  // Round first, so 59.96s reads 1:00.0 and never 0:60.0.
  const units = tenths ? Math.round(ms / 100) : Math.floor(ms / 1000)
  const per = tenths ? 600 : 60
  const m = Math.floor(units / per)
  const r = units - m * per
  const sec = tenths ? (r / 10).toFixed(1).padStart(4, '0') : String(r).padStart(2, '0')
  return `${m}:${sec}`
}

/** 83500 -> "00:01:23,500", the SRT stamp. */
export function srtStamp(ms: number): string {
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const r = Math.round(ms % 1000)
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`
}

/** How long a page's title card holds before the page rises: through its
    first line of narration, never a blink and never a wait. */
export function cardMs(b: Timed): number {
  const first = lineTimes(b)[0]
  return Math.round(Math.max(3600, Math.min(6400, (first?.end ?? 0) + 500)))
}
