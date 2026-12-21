// Shared league-bundle accessor used by:
//   • the public almanac route (/leagues/<slug>/[[...path]])
//   • OG image generators under /api/og/*
//   • the weekly digest and recap facts
//
// ONE cache entry per league for all of them. unstable_cache keys on the
// callback's source text as well as the key parts, so two copies of
// `async () => exportLeague(...)` in two modules never share an entry even
// at the same version. Until 2026-11-20 the almanac kept its own copy (at
// v84) while this file sat at v73, and every league's full history was
// built twice an hour, once per cache. Everything goes through here now.
//
// Bundles are tagged `league-<id>`. Writers bust that tag with
// `revalidateTag(tag, { expire: 0 })`, not 'max': the almanac's data files
// are CDN-cached under the same tag, and after a 'max' bust the CDN's
// background refresh would get the STALE bundle back from here (unstable_cache
// serves stale while it rebuilds) and keep it for the rest of its life.
// expire:0 makes the next read rebuild, so the refresh gets fresh data.

import { unstable_cache } from 'next/cache'
import { exportLeague, type ExportBundle } from '@/lib/export/pams'
import { devBundleGet, devBundleSet } from '@/lib/devCache'

// Bundle schema version. Bump this when the bundle shape changes in a
// way that the templates need to see immediately — adding a new field,
// renaming an existing one, etc. Bumping forces unstable_cache to
// recompute on the next request instead of waiting out the TTL.
//
// v81: current_form.json stopped counting half-played weeks, so every
// league that synced mid-week is holding a Form Sheet full of phantom
// 1-0 records until its bundle is rebuilt.
// v82: records_watch.json's Quickest-to-X chaser_sub carries points + ppg
// on the points tiers instead of a W-L that had nothing to do with the race.
// v83: multi-week playoff rounds fold into one game with per-week legs,
// league.json carries eras + season_rules, and the ESPN seed "champions"
// of 2026 are gone.
// v84: the weekly_lineups read used to hit Supabase's 8s statement
// timeout and fall back to no rows, so cached bundles can be missing Best
// Coach, Roster Building and the lineup half of Manager DNA.
// v85: the cached value is { builtAt, bundle } so the almanac can cap its
// CDN copies at the bundle's remaining life; OG/recap/weekly moved onto
// the almanac's entry instead of a separate v73 one.
export const BUNDLE_VERSION = 'v85'

// How long a built bundle is trusted before the next read rebuilds it.
// Writers bust the tag sooner; this covers what changes with the clock
// (the NFL week, live-season windows).
//
// 24 hours, not 1. Every data write busts the tag (syncs, the weekly
// refresh, the trade sweep when it finds a new trade, settings edits), so the
// TTL only matters for the clock, and the Tuesday refresh busts every live
// league when the week turns over anyway. At 1 hour, any visit to a league
// more than an hour after the last one, bots included, rebuilt that league's
// whole history, a big CPU cost on the Hobby plan that paused the site on
// 2026-11-19 and 2026-12-21. The almanac's CDN copies of data
// files live as long as the bundle does, so they now last a day too.
export const BUNDLE_TTL_S = 24 * 3600

export type StampedBundle = { builtAt: number; bundle: ExportBundle }

// Concurrent callers awaiting the same bundle. A hub landing fires the page
// plus five preloaded data/*.json files at once, and on a cold cache
// unstable_cache has nothing to hand back yet, so all six would run their
// own exportLeague(). Sharing the in-flight Promise collapses everything
// that lands on the same instance into one build. Only held for the life of
// the lookup: unstable_cache owns the actual caching (and its tag bust), so
// nothing here can go stale behind it.
const inFlight = new Map<string, Promise<unknown>>()

export function singleFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const hit = inFlight.get(key)
  if (hit) return hit as Promise<T>
  const p = run()
  inFlight.set(key, p)
  const release = () => {
    if (inFlight.get(key) === p) inFlight.delete(key)
  }
  p.then(release, release)
  return p
}

// The bundle plus when it was built. Slug is in the key alongside leagueId
// because the jake-only live previews (records_watch.json, milestones.json)
// are computed inside exportLeague when slug === 'jake', so a slug rename
// rebuilds instead of waiting out the TTL.
export function getStampedLeagueBundle(leagueId: string, slug: string): Promise<StampedBundle> {
  if (process.env.NODE_ENV !== 'production') {
    // Dev: in-memory cache (30s TTL, see @/lib/devCache), busted by the sync
    // route after each ingest. No CDN in dev, so builtAt only needs to be
    // plausible.
    const cacheKey = `${leagueId}|${slug}`
    let p = devBundleGet(cacheKey)
    if (!p) {
      p = exportLeague(leagueId, { slug })
      devBundleSet(cacheKey, p)
    }
    return p.then((bundle) => ({ builtAt: Date.now(), bundle }))
  }
  return singleFlight(`${BUNDLE_VERSION}|${leagueId}|${slug}`, () =>
    unstable_cache(
      async (): Promise<StampedBundle> => {
        const bundle = await exportLeague(leagueId, { slug })
        return { builtAt: Date.now(), bundle }
      },
      ['pams-bundle', BUNDLE_VERSION, leagueId, slug],
      { tags: [`league-${leagueId}`], revalidate: BUNDLE_TTL_S }
    )()
  )
}

export async function getLeagueBundle(leagueId: string, slug: string): Promise<ExportBundle> {
  return (await getStampedLeagueBundle(leagueId, slug)).bundle
}
