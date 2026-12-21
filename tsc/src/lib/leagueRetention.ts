// How long TSC keeps a league nobody is paying for or using.
//
// Decided 2026-12-21 (was 6 months after a plan lapsed, and abandoned
// leagues were never cleaned up). The free Supabase database is capped at
// 500 MB and was over it, and a Sleeper or ESPN league can be synced again
// from scratch in about ten minutes, so holding one for months bought
// nothing.
//
// Only leagues whose platform can still be re-synced are ever deleted.
// fantasy.nfl.com shut down ahead of 2026 and Yahoo refuses TSC's API
// access, so an NFL.com or Yahoo league deleted here could never come back.
// Those are kept, and never get a deletion date.
//
// The cleanup itself runs weekly from GitHub Actions (lib/cron/cleanup.ts).

/** Platforms whose leagues can be re-imported in full by a new sync. */
export const RESYNCABLE_PLATFORMS = ['sleeper', 'espn'] as const

export function canResync(platform: string | null | undefined): boolean {
  return (RESYNCABLE_PLATFORMS as readonly string[]).includes(platform ?? '')
}

/** Days a league is kept after its owner's plan or trial ends. */
export const LAPSED_GRACE_DAYS = 30

/**
 * A league never published, and neither created nor synced in this many
 * days, is abandoned: a signup that started setting up and walked away.
 */
export const ABANDONED_AFTER_DAYS = 60
