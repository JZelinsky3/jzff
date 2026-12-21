// The two heavy scheduled ingests, shared by their API routes and by
// scripts/cron/run.mjs, which runs them on GitHub's machines instead of
// Vercel's.
//
// Why both: Vercel's Hobby plan gives 4 hours of Fluid Active CPU a month,
// and the site was paused for going over it on 2026-11-19 and again on
// 2026-12-21. These two jobs walk every live league, so the schedule now runs
// them from GitHub Actions, which costs nothing. The routes stay for hand runs.
//
// Nothing here calls revalidateTag. That only works inside Next on Vercel, so
// each caller busts the returned leagues itself: the routes directly, the
// script through /api/cron/bust/.

import { createAdminClient } from '@/lib/supabase/admin'
import { ingestSleeperSource } from '@/lib/ingest/sleeper'
import { ingestEspnSource, type EspnSourceSettings } from '@/lib/ingest/espn'
import { ingestYahooSource } from '@/lib/ingest/yahoo'
import { getValidAccessToken as getYahooAccessToken } from '@/lib/platforms/yahoo'
import { sleeper } from '@/lib/platforms/sleeper'
import { isLeagueLocked } from '@/lib/leagueTier'
import type { IngestStages, IngestYearRange } from '@/lib/ingest/stages'
import { getNflClock } from '@/lib/nflClock'

type Db = ReturnType<typeof createAdminClient>

type LiveSource = {
  id: string
  league_id: string
  platform: string
  external_id: string
  walk_history: boolean
  settings: unknown
  last_synced_at: string | null
}

// What a free league's live source syncs each week. Scores are all the weekly
// recap needs; lineups, drafts and trades feed the paid pages.
const SCORES_ONLY: IngestStages = { matchups: true, lineups: false, drafts: false, trades: false }

const TRADES_ONLY: IngestStages = { matchups: false, drafts: false, lineups: false, trades: true }

/** One tier lookup per league per run, however many sources it has. */
function lockedLookup(db: Db) {
  const cache = new Map<string, boolean>()
  return async (leagueId: string): Promise<boolean> => {
    const hit = cache.get(leagueId)
    if (hit !== undefined) return hit
    const { data: lg } = await db.from('leagues').select('owner_id').eq('id', leagueId).maybeSingle()
    const locked = await isLeagueLocked(leagueId, lg?.owner_id ?? null)
    cache.set(leagueId, locked)
    return locked
  }
}

async function liveSources(db: Db): Promise<LiveSource[]> {
  const { data } = await db
    .from('league_sources')
    .select('id, league_id, platform, external_id, walk_history, settings, last_synced_at')
    .eq('is_live', true)
    .order('id', { ascending: true })
  return (data ?? []) as LiveSource[]
}

// ── Weekly refresh ─────────────────────────────────────────────────────────

export type RefreshResult = {
  season: number
  done: boolean
  nextOffset: number | null
  sources: number
  synced: number
  total: number
  skipped: number
  elapsedMs: number
  results: Array<{ source: string; league_id: string; ok: boolean; seasons?: number; warnings?: string[]; error?: string }>
  skippedDetail: Array<{ source: string; league_id: string; reason: string }>
  /** Leagues whose data changed. The caller busts their cache tags. */
  touchedLeagues: string[]
}

export type RefreshOptions = {
  offset?: number
  /** Stop STARTING new sources after this much wall clock. Infinity = no cap. */
  budgetMs?: number
  /**
   * Backup pass: only sources a previous pass this week didn't finish, plus
   * any league whose recap is held waiting on scores. When the Tuesday
   * morning run worked, this does nothing at all.
   */
  backup?: boolean
}

/** Tuesday 05:00 UTC (midnight ET) at or before `now`: the start of the recap week. */
export function recapWeekStart(now = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 5))
  const back = (d.getUTCDay() - 2 + 7) % 7
  d.setUTCDate(d.getUTCDate() - back)
  if (d > now) d.setUTCDate(d.getUTCDate() - 7)
  return d
}

async function heldLeagues(db: Db, season: number): Promise<Set<string>> {
  const { data } = await db
    .from('weekly_recaps')
    .select('league_id')
    .eq('season_year', season)
    .eq('status', 'held')
    .gte('updated_at', new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString())
  return new Set((data ?? []).map((r) => r.league_id as string))
}

export async function refreshLiveSources(opts: RefreshOptions = {}): Promise<RefreshResult> {
  const startedAt = Date.now()
  const offset = Math.max(0, opts.offset ?? 0)
  const budgetMs = opts.budgetMs ?? Infinity

  // Only the season in progress. Falling back to the calendar year when the
  // clock is unreachable costs one wasted pass in early January at worst.
  const season = (await getNflClock())?.season ?? new Date().getUTCFullYear()
  // Same window, two spellings: sleeper/yahoo take {seasonStart, seasonEnd},
  // espn takes IngestYearRange's {from, to}.
  const range = { seasonStart: season, seasonEnd: season }
  const espnRange: IngestYearRange = { from: season, to: season }

  const db = createAdminClient()
  const isLocked = lockedLookup(db)
  const all = await liveSources(db)

  let wanted: (src: LiveSource) => boolean = () => true
  if (opts.backup) {
    const since = recapWeekStart().getTime()
    const held = await heldLeagues(db, season)
    wanted = (src) =>
      held.has(src.league_id) || !src.last_synced_at || Date.parse(src.last_synced_at) < since
  }

  const results: RefreshResult['results'] = []
  const skippedDetail: RefreshResult['skippedDetail'] = []
  const touched = new Set<string>()
  let cursor = offset

  for (const src of all.slice(offset)) {
    // Out of budget: stop cleanly and say where to resume, rather than
    // running into the function cap and losing everything above.
    if (Date.now() - startedAt > budgetMs) break
    cursor++
    // fantasy.nfl.com was retired ahead of 2026 and serves nothing.
    if (src.platform === 'nfl') {
      skippedDetail.push({ source: src.external_id, league_id: src.league_id, reason: 'nfl-sunset' })
      continue
    }
    if (!wanted(src)) {
      skippedDetail.push({ source: src.external_id, league_id: src.league_id, reason: 'already-synced' })
      continue
    }
    const stages = (await isLocked(src.league_id)) ? SCORES_ONLY : undefined
    try {
      let out
      if (src.platform === 'sleeper') {
        out = await ingestSleeperSource(src.league_id, src.external_id, src.walk_history, range, stages)
      } else if (src.platform === 'espn') {
        out = await ingestEspnSource(
          src.league_id,
          src.external_id,
          (src.settings ?? {}) as EspnSourceSettings,
          stages,
          espnRange,
        )
      } else if (src.platform === 'yahoo') {
        const { data: lg } = await db.from('leagues').select('owner_id').eq('id', src.league_id).maybeSingle()
        if (!lg?.owner_id) throw new Error('Yahoo league has no owner; cannot refresh.')
        const token = await getYahooAccessToken(lg.owner_id, db)
        out = await ingestYahooSource(src.league_id, src.external_id, src.walk_history, token, range, stages)
      } else {
        throw new Error(`${src.platform} sync not implemented`)
      }
      await db.from('league_sources').update({ last_synced_at: new Date().toISOString() }).eq('id', src.id)
      touched.add(src.league_id)
      // `seasons` and `warnings` separate "this ran" from "this did anything":
      // a stale source year range returns ok having ingested nothing.
      results.push({
        source: src.external_id,
        league_id: src.league_id,
        ok: true,
        seasons: out.seasonsIngested,
        ...(out.warnings.length ? { warnings: out.warnings } : {}),
      })
    } catch (err) {
      results.push({
        source: src.external_id,
        league_id: src.league_id,
        ok: false,
        error: err instanceof Error ? err.message : 'unknown error',
      })
    }
  }

  for (const leagueId of touched) {
    await db.from('leagues').update({ last_synced_at: new Date().toISOString() }).eq('id', leagueId)
  }

  const done = cursor >= all.length
  return {
    season,
    done,
    nextOffset: done ? null : cursor,
    sources: all.length,
    synced: results.filter((r) => r.ok).length,
    total: results.length,
    skipped: skippedDetail.length,
    elapsedMs: Date.now() - startedAt,
    results,
    skippedDetail,
    touchedLeagues: [...touched],
  }
}

// ── Trade sweep ────────────────────────────────────────────────────────────

// The NFL season year, which is not the calendar year from January through
// the Super Bowl. Sleeper's /state/nfl is authoritative; the date fallback
// uses March as the rollover so a February run still reports the season that
// is finishing.
async function currentSeasonYear(): Promise<number> {
  try {
    const st = await sleeper.state()
    const y = Number(st?.season)
    if (Number.isFinite(y) && y > 2000) return y
  } catch {
    // fall through to the date estimate
  }
  const now = new Date()
  return now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1
}

export type TradeSweepResult = {
  year: number
  results: Array<{ source: string; league_id: string; ok: boolean; trades?: number; error?: string }>
  skipped: Array<{ source: string; league_id: string; reason: string }>
  /**
   * Leagues that gained a trade this sweep. Only these get their cache busted:
   * the ingest re-upserts every trade of the season every time, so busting
   * every league it touched rebuilt every live league's almanac twice a day
   * for nothing.
   */
  changedLeagues: string[]
}

async function tradeCount(db: Db, leagueId: string): Promise<number> {
  const { count } = await db
    .from('trades')
    .select('id', { count: 'exact', head: true })
    .eq('league_id', leagueId)
  return count ?? 0
}

export async function syncLiveTrades(): Promise<TradeSweepResult> {
  const db = createAdminClient()
  const year = await currentSeasonYear()
  const isLocked = lockedLookup(db)
  const sources = await liveSources(db)

  const results: TradeSweepResult['results'] = []
  const skipped: TradeSweepResult['skipped'] = []
  const before = new Map<string, number>()

  for (const src of sources) {
    // Trades are a paid feature, so a UDFA league's sources aren't fetched.
    if (await isLocked(src.league_id)) {
      skipped.push({ source: src.external_id, league_id: src.league_id, reason: 'udfa-locked' })
      continue
    }
    if (src.platform === 'nfl') {
      skipped.push({ source: src.external_id, league_id: src.league_id, reason: 'nfl-sunset' })
      continue
    }
    if (!before.has(src.league_id)) before.set(src.league_id, await tradeCount(db, src.league_id))
    try {
      let trades = 0
      if (src.platform === 'sleeper') {
        // walk_history forced false: a current-season sweep has no reason to
        // walk back through immutable history sources.
        const r = await ingestSleeperSource(
          src.league_id, src.external_id, false, { seasonStart: year, seasonEnd: year }, TRADES_ONLY,
        )
        trades = r.tradesIngested ?? 0
      } else if (src.platform === 'espn') {
        const r = await ingestEspnSource(
          src.league_id, src.external_id, (src.settings ?? {}) as EspnSourceSettings, TRADES_ONLY,
          { from: year, to: year },
        )
        trades = r.tradesIngested ?? 0
      } else if (src.platform === 'yahoo') {
        const { data: lg } = await db.from('leagues').select('owner_id').eq('id', src.league_id).maybeSingle()
        if (!lg?.owner_id) throw new Error('Yahoo league has no owner; cannot sync trades.')
        const token = await getYahooAccessToken(lg.owner_id, db)
        const r = await ingestYahooSource(
          src.league_id, src.external_id, false, token, { seasonStart: year, seasonEnd: year }, TRADES_ONLY,
        )
        trades = r.tradesIngested ?? 0
      } else {
        throw new Error(`${src.platform} trade sync not implemented`)
      }
      results.push({ source: src.external_id, league_id: src.league_id, ok: true, trades })
    } catch (err) {
      results.push({
        source: src.external_id,
        league_id: src.league_id,
        ok: false,
        error: err instanceof Error ? err.message : 'unknown error',
      })
    }
  }

  const changedLeagues: string[] = []
  for (const [leagueId, n] of before) {
    if ((await tradeCount(db, leagueId)) !== n) changedLeagues.push(leagueId)
  }
  return { year, results, skipped, changedLeagues }
}
