// The narration, timed to the film: Markdown to read and voice from, or SRT
// for a voice tool that places lines by timestamp (and for burned-in
// captions). Same clock as the player, so the two always agree. Dev only.
//
//   /design/reel/script/?film=almanac&format=md
//   /design/reel/script/?film=season&format=srt

import { FILMS, badAnchors, type FilmId } from '../films'
import { WPM, beatMs, clock, lineTimes, srtStamp } from '../timing'

export async function GET(req: Request) {
  if (process.env.NODE_ENV === 'production' && !process.env.TSC_REEL) return new Response('Not found', { status: 404 })
  const sp = new URL(req.url).searchParams
  const id: FilmId = sp.get('film') === 'season' ? 'season' : 'almanac'
  const film = FILMS[id]
  const format = sp.get('format') === 'srt' ? 'srt' : 'md'

  let t0 = 0
  const rows: { beat: string; i: number; start: number; end: number; text: string }[] = []
  const beats: { name: string; start: number; ms: number; words: number; lines: { start: number; end: number; text: string }[] }[] = []
  film.beats.forEach((b, i) => {
    const ms = beatMs(b)
    const lines = lineTimes(b).map((l) => ({ start: t0 + l.start, end: t0 + l.end, text: l.text }))
    lines.forEach((l) => rows.push({ beat: b.name, i, ...l }))
    beats.push({ name: b.name, start: t0, ms, words: lineTimes(b).reduce((s, l) => s + l.words.length, 0), lines })
    t0 += ms
  })

  if (format === 'srt') {
    const out = rows.map((r, n) => `${n + 1}\n${srtStamp(r.start)} --> ${srtStamp(r.end)}\n${r.text}\n`).join('\n')
    return new Response(out, { headers: { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': `inline; filename="league-reel-${id}.srt"` } })
  }

  const words = beats.reduce((s, b) => s + b.words, 0)
  const bad = badAnchors(film)
  const md = [
    ...(bad.length ? ['> Cues that point at words no longer in their line:', ...bad.map((b) => `> - ${b}`), ''] : []),
    `# The Sunday Chronicle: ${film.title}`,
    '',
    `${film.sub}. Runs ${clock(t0, false)}, ${words} words of narration, paced for about ${WPM} words a minute.`,
    '',
    'How to voice it: generate each section below as its own clip and drop it in at the section\'s start time. Every section has a second or more of quiet at its end, so a voice that runs a little slow still lands before the next one. The timestamp beside each line is when the picture expects to hear it; the SRT file has the same lines and times for tools that place audio by subtitle.',
    '',
    'Say "thesundaychronicle.app" as "the Sunday Chronicle dot app". Numbers are written the way they should be read.',
    '',
    ...beats.flatMap((b, i) => [
      `## ${String(i + 1).padStart(2, '0')}. ${b.name} · ${clock(b.start)} to ${clock(b.start + b.ms)}`,
      '',
      ...b.lines.map((l) => `\`${clock(l.start)}\` ${l.text}`),
      '',
    ]),
  ].join('\n')
  return new Response(md, { headers: { 'content-type': 'text/markdown; charset=utf-8', 'content-disposition': `inline; filename="league-reel-${id}.md"` } })
}
