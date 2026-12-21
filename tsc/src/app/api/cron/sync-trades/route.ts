// Cron — trades-only re-ingest of the current season.
//
// WHY THIS EXISTS, SEPARATE FROM /api/cron/refresh:
// Trades used to reach the database through one path only, the full weekly
// refresh that runs Tuesday night. Everything else in the trade pipeline is
// daily, so the weekly step set the pace: a trade agreed to on a Wednesday
// did not exist on the site until the following Tuesday, got graded the
// next morning, and landed on the page eight days after the league had
// already moved on. For an in-season feature that is the whole ballgame.
//
// The full refresh is too heavy to run daily (every week's matchups, every
// lineup, every draft, for every live source). The ingest is stage-gated,
// so this route runs the trades stage alone, scoped to the current season.
// That skips the per-week matchup and lineup fetches entirely and leaves
// the weekly refresh to do what only it can do.
//
// Trades ingest is idempotent: transactions are keyed by their platform id,
// so re-walking the same weeks every day re-writes the same rows and picks
// up whatever is new. A missed day costs nothing but a day.
//
// Grading does NOT happen here. It runs afterwards in /api/cron/grade-trades,
// which is deliberately sequenced after the value refresh so nothing gets
// graded against yesterday's market. See .github/workflows/cron.yml.
//
// The SCHEDULE no longer calls this route: cron.yml runs the same code
// (lib/cron/liveJobs syncLiveTrades) on GitHub's machines through
// scripts/cron/run.mjs, to keep it off Vercel's Hobby CPU allowance. This
// route stays for hand runs.

import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { devCacheBust } from '@/lib/devCache'
import { syncLiveTrades } from '@/lib/cron/liveJobs'

export const maxDuration = 300

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const { year, results, skipped, changedLeagues } = await syncLiveTrades()

  // Deliberately NOT stamping league_sources.last_synced_at here. That field
  // is the user-facing "last synced" on the sources page and it means a FULL
  // sync; a trades-only pass touching it would tell a commissioner their
  // matchups were current when they are up to a week old.
  //
  // Only leagues that gained a trade are busted. The ingest re-upserts every
  // trade of the season every run, so busting everything it touched rebuilt
  // every live league's whole almanac twice a day for nothing.
  for (const leagueId of changedLeagues) {
    revalidateTag(`league-${leagueId}`, { expire: 0 })
    devCacheBust(leagueId)
  }

  const tradesIngested = results.reduce((n, r) => n + (r.trades ?? 0), 0)
  return NextResponse.json({
    season: year,
    synced: results.filter((r) => r.ok).length,
    total: results.length,
    tradesIngested,
    changedLeagues: changedLeagues.length,
    skipped: skipped.length,
    results,
    skippedDetail: skipped,
  })
}
