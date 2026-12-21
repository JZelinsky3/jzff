// Weekly league cleanup, run from GitHub Actions (scripts/cron/run.mjs
// cleanup). Deletes two kinds of league, by the rules in lib/leagueRetention:
//
//   lapsed     its grace_period_ends_at has passed: the owner's plan or trial
//              ended LAPSED_GRACE_DAYS ago and they didn't come back.
//   abandoned  never published, and neither created nor synced for
//              ABANDONED_AFTER_DAYS: a signup that walked away mid-setup.
//
// Never deleted, whatever the dates say:
//   * NFL.com and Yahoo leagues (can't be re-synced; see leagueRetention),
//   * Joey's own accounts (site admins and his zelinsky test logins),
//   * anyone with an active or trialing plan, a live comp or a lifetime pass.
//     A lapsed league whose owner is back on a plan has its date cleared, in
//     case the Stripe webhook missed the reactivation.
//
// Deleting the leagues row cascades to every league-scoped table (seasons,
// matchups, weekly_lineups, drafts, trades, visits...). The ESPN logo copies
// are shared by logo id across leagues, so storage is left alone.

import { createAdminClient } from '@/lib/supabase/admin'
import { isOwnEmail } from '@/lib/ownAccounts'
import { compIsActive } from '@/lib/siteAdmin'
import { isLifetimeUser } from '@/lib/stripe'
import { ABANDONED_AFTER_DAYS, RESYNCABLE_PLATFORMS } from '@/lib/leagueRetention'

const DAY_MS = 86_400_000

export type CleanupLeague = {
  id: string
  slug: string
  platform: string
  reason: 'lapsed' | 'abandoned'
}

export type CleanupResult = {
  dryRun: boolean
  deleted: CleanupLeague[]
  /** Lapsed leagues whose owner is back on a plan: their date was cleared. */
  regraced: string[]
  errors: string[]
}

export async function cleanupLeagues(opts: { dryRun?: boolean } = {}): Promise<CleanupResult> {
  const dryRun = !!opts.dryRun
  const db = createAdminClient()
  const now = Date.now()

  // Who must never lose a league.
  const [{ data: admins }, { data: subs }, { data: comps }, usersRes] = await Promise.all([
    db.from('site_admins').select('user_id'),
    db.from('subscriptions').select('user_id, status'),
    db.from('comp_grants').select('user_id, expires_at'),
    db.auth.admin.listUsers({ perPage: 1000 }),
  ])
  const protectedOwners = new Set<string>((admins ?? []).map((a) => a.user_id as string))
  for (const u of usersRes.data?.users ?? []) if (isOwnEmail(u.email)) protectedOwners.add(u.id)
  for (const s of subs ?? []) if (s.status === 'active' || s.status === 'trialing') protectedOwners.add(s.user_id as string)
  for (const c of comps ?? []) if (compIsActive(c)) protectedOwners.add(c.user_id as string)
  const isProtected = (ownerId: string) => protectedOwners.has(ownerId) || isLifetimeUser(ownerId)

  const errors: string[] = []
  const victims: CleanupLeague[] = []
  const regraced: string[] = []

  // Lapsed: grace date passed.
  const { data: lapsed, error: lapsedErr } = await db
    .from('leagues')
    .select('id, slug, platform, owner_id')
    .lt('grace_period_ends_at', new Date(now).toISOString())
    .in('platform', [...RESYNCABLE_PLATFORMS])
  if (lapsedErr) errors.push(`lapsed: ${lapsedErr.message}`)
  for (const l of lapsed ?? []) {
    if (isProtected(l.owner_id)) {
      regraced.push(l.slug)
      if (!dryRun) await db.from('leagues').update({ grace_period_ends_at: null }).eq('id', l.id)
      continue
    }
    victims.push({ id: l.id, slug: l.slug, platform: l.platform, reason: 'lapsed' })
  }

  // Abandoned: never published, untouched for ABANDONED_AFTER_DAYS.
  const cutoff = new Date(now - ABANDONED_AFTER_DAYS * DAY_MS).toISOString()
  const { data: stale, error: staleErr } = await db
    .from('leagues')
    .select('id, slug, platform, owner_id, last_synced_at')
    .is('published_at', null)
    .lt('created_at', cutoff)
    .in('platform', [...RESYNCABLE_PLATFORMS])
  if (staleErr) errors.push(`abandoned: ${staleErr.message}`)
  for (const l of stale ?? []) {
    if (l.last_synced_at && l.last_synced_at >= cutoff) continue
    if (isProtected(l.owner_id)) continue
    if (victims.some((v) => v.id === l.id)) continue
    victims.push({ id: l.id, slug: l.slug, platform: l.platform, reason: 'abandoned' })
  }

  const deleted: CleanupLeague[] = []
  for (const v of victims) {
    if (dryRun) { deleted.push(v); continue }
    const { error } = await db.from('leagues').delete().eq('id', v.id)
    if (error) errors.push(`${v.slug}: ${error.message}`)
    else deleted.push(v)
  }
  return { dryRun, deleted, regraced, errors }
}
