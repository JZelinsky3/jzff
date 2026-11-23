import type { Metadata } from 'next'
import { Caveat } from 'next/font/google'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import type { FilmId } from './films'
import { recapEmail, reportEmail } from './emails'
import { Reel } from './Reel'
import './reel.css'

// Two explainer films for the league pages, made to be watched here and then
// rendered to MP4 (scripts/league-reel/render.py): the almanac (history) and
// the live season. Each beat is a real demo page driven like a camera, or a
// scene built from the site's own pieces, timed to a narration script
// (films.ts, timing.ts) that /design/reel/script/ prints as Markdown or SRT.
// Dev only, like the other labs: it 404s in production.
//
//   /design/reel/?film=almanac        film one (default)
//   /design/reel/?film=season         film two
//   &beat=4&t=6000                    start at the 5th beat, 6s in
//   &cc=0                             captions off
//   &fit=0                            the frame at 1280x720, not fitted to the window
//   &hold=1                           stop on that moment (for checking a still)
//   &speed=3                          run the clock fast (for checking every tap)

const pen = Caveat({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-caveat' })

export const metadata: Metadata = { title: 'League Reel', robots: { index: false, follow: false } }

type SP = { film?: string; cc?: string; fit?: string; beat?: string; t?: string; hold?: string; speed?: string }

export default async function ReelPage({ searchParams }: { searchParams: Promise<SP> }) {
  if (process.env.NODE_ENV === 'production' && !process.env.TSC_REEL) notFound()
  const sp = await searchParams
  const film: FilmId = sp.film === 'season' ? 'season' : 'almanac'
  const h = await headers()
  const origin = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host') ?? 'localhost:3000'}`

  let recap = null
  try {
    recap = recapEmail(origin)
  } catch (e) {
    console.error('reel: recap email', e)
  }
  const report = film === 'season' ? await reportEmail(origin).catch((e) => ({ error: String(e) })) : null

  return (
    <main className={`rl-page ${pen.variable}`}>
      <Reel
        film={film}
        emails={{ recap, report }}
        opts={{ cc: sp.cc !== '0', fit: sp.fit !== '0', beat: Math.max(0, Number(sp.beat ?? 0) || 0), t: Math.max(0, Number(sp.t ?? 0) || 0), hold: sp.hold === '1', speed: Math.min(6, Math.max(0.25, Number(sp.speed ?? 1) || 1)) }}
      />
    </main>
  )
}
