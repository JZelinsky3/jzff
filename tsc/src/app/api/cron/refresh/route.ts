import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { devCacheBust } from '@/lib/devCache'
import { refreshLiveSources } from '@/lib/cron/liveJobs'

export const maxDuration = 300

// Weekly live sync. The SCHEDULE no longer calls this: .github/workflows/
// cron.yml runs the same code (lib/cron/liveJobs) on GitHub's machines via
// scripts/cron/run.mjs, because this walk was one of the biggest users of
// Vercel's Hobby CPU allowance. This route stays for hand runs.
//
// Re-ingests every league_source flagged is_live (the in-progress season): pulls the finished
// week's scores and the upcoming week's matchups. History sources are
// immutable, so they're skipped.
//
// The current pick'ems week is NOT advanced here — it's derived on read from
// the season start date (see src/lib/liveSeason.ts), so it advances on its own.
//
// ── TWO REASONS THIS USED TO 504 ─────────────────────────────────────────
// The first scheduled run of this route (2026-09-15) died on the 300s
// function cap at 5m08s, taking the whole chain with it.
//
//  1. It passed no year range, so a "live sync" re-walked every season of
//     every league's entire history, every week. pams alone is seven years.
//     Nothing before the current season can change, so the walk is now
//     pinned to the NFL clock's season and the other six years are never
//     fetched. This is the fix that matters.
//  2. Even so, one request for every live source in the system is unbounded
//     work in a bounded function: it gets slower with every league that
//     signs up, and the failure mode is a 504 that syncs some leagues and
//     silently abandons the rest. So the route now stops when it runs out
//     of time budget and reports where it stopped, and the workflow calls
//     it again from there.
//
// Paging is by `?offset=` over sources in a stable id order, NOT by a
// "sync the stalest first" cursor. Offsets always advance, so a source that
// throws every time can't wedge the loop into retrying it forever while the
// leagues behind it never sync.
//
// Auth: `Authorization: Bearer ${CRON_SECRET}`. Fail closed if CRON_SECRET is
// unset so a missing-env misconfiguration doesn't open the ingest endpoint to
// anonymous callers.

// Stop STARTING new sources after this much wall clock, leaving the rest of
// maxDuration for the one already in flight to land. A single season ingest
// is tens of seconds; 120s of headroom covers a slow one without inviting a
// 504 that would lose the results collected so far.
const START_BUDGET_MS = 180_000

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const params = new URL(req.url).searchParams
  const offset = Math.max(0, Number(params.get('offset') ?? 0) || 0)
  const { touchedLeagues, ...out } = await refreshLiveSources({
    offset,
    budgetMs: START_BUDGET_MS,
    backup: params.get('backup') === '1',
  })

  for (const leagueId of touchedLeagues) {
    revalidateTag(`league-${leagueId}`, { expire: 0 })
    devCacheBust(leagueId)
  }

  return NextResponse.json(out)
}
