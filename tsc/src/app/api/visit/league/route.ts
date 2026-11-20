// POST /api/visit/league
// Body: { slug: string, vid: string, recap?: { year, week, medium, content } }
//
// One page view of a league's public pages (the almanac, Live Season, the
// recap, awards, games). Fired from the page by a small script the almanac
// route injects, and by <LeagueVisitPing /> on the React league pages.
// Read back on /admin/activity; see migration 0072 for what a row means.
//
// Fired from the browser rather than counted in the almanac route on
// purpose: crawlers fetch those pages constantly and almost never run the
// script, and a crawler that does still has no stored id to come back with.
//
// Public (no auth gate) because signed-out visitors are most of the count.
// Site admins are skipped, so checking on somebody's league from /admin
// doesn't make it look busier.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { isSiteAdmin } from '@/lib/siteAdmin'
import { isOwnEmail } from '@/lib/ownAccounts'

const SITE_TZ = 'America/New_York'
function siteDay(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SITE_TZ }).format(new Date())
}

const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly|whatsapp|telegram/i

const schema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,80}$/),
  vid: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  // Sent from a recap edition page; see recordRecapView below.
  recap: z.object({
    year: z.number().int().min(2000).max(2100),
    week: z.number().int().min(1).max(25),
    medium: z.string().max(20),
    content: z.string().max(20),
  }).optional(),
})

const skipped = () => NextResponse.json({ ok: true, recorded: false })

export async function POST(req: NextRequest): Promise<Response> {
  // Only the live site counts. A dev server or preview deploy writes to the
  // same database, and screenshot runs against a local server (a fresh
  // browser each time) showed up as two dozen new "people" on pams on
  // 2026-10-13.
  if (process.env.VERCEL_ENV !== 'production') return skipped()
  // The page now waits for human input before pinging (lib/leagueVisit.ts),
  // which is what stops crawlers wearing a normal Chrome UA. This is the
  // cheap backstop: no UA at all, a bot UA, or headless Chrome admitting it
  // in the client hints while the UA string pretends otherwise.
  const ua = req.headers.get('user-agent') ?? ''
  if (!ua || BOT_UA.test(ua) || /HeadlessChrome/i.test(req.headers.get('sec-ch-ua') ?? '')) return skipped()
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return skipped()
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) return skipped()
  const { slug, vid, recap } = parsed.data

  const db = createAdminClient()
  const supabase = await createClient()
  const [{ data: league }, { data: { user } }] = await Promise.all([
    db.from('leagues').select('id, owner_id, published_at').eq('slug', slug).maybeSingle(),
    supabase.auth.getUser(),
  ])
  if (!league?.published_at) return skipped()
  if (user && (isOwnEmail(user.email) || (await isSiteAdmin(user.id)))) return skipped()

  const role = !user ? 'visitor' : user.id === league.owner_id ? 'owner' : 'member'
  const visitor = user ? `u:${user.id}` : `a:${vid}`
  if (recap) {
    // A reader of one recap edition, for /admin/mailing-lists (0075). The
    // email's links say which copy was clicked (utm_content owner or list);
    // the commissioner signed in counts as the owner wherever they came from.
    const { error: recapError } = await db.rpc('record_recap_view', {
      p_league: league.id,
      p_year: recap.year,
      p_week: recap.week,
      p_visitor: visitor,
      p_role: role === 'owner' || recap.content === 'owner' ? 'owner' : recap.content === 'list' ? 'subscriber' : 'other',
      p_source: recap.medium === 'email' ? 'email' : recap.medium === 'share' ? 'share' : 'direct',
    })
    if (recapError) console.error('[visit/league] record_recap_view failed:', recapError.message)
  }
  const { error } = await db.rpc('record_league_visit', {
    p_league: league.id,
    p_day: siteDay(),
    p_visitor: visitor,
    p_role: role,
  })
  if (error) {
    // Logged so a missing migration 0072 is findable; never shown.
    console.error('[visit/league] record_league_visit failed:', error.message)
    return skipped()
  }
  return NextResponse.json({ ok: true, recorded: true })
}
