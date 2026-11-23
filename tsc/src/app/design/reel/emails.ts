// The two emails the reel opens on a phone, rendered by the real email code.
//
// The Tuesday recap is the demo league's own edition (lib/recap/demo). The
// demo has no Progress Report, so that one is pams' latest, with every
// manager, team, avatar and the league itself swapped for the Lakeside
// League's twelve (the same cast build-demo-recap.mjs uses), and checked for
// any pams name that got through. A leak hides the email rather than show it.

import { DEMO_RECAP } from '@/lib/recap/demo'
import { renderRecapEmail } from '@/lib/recap/email'
import type { ReportView } from '@/lib/report/build'
import { loadReportCached } from '@/lib/report/cached'
import { renderReportEmail, reportSubject } from '@/lib/report/email'
import { createAdminClient } from '@/lib/supabase/admin'

const PAMS = '1f7ccf54-d49d-4050-af1c-55ac27e73abf'

const NORTH: [number, string, string][] = [
  [1001, 'Marcus', 'Stoneridge Hammers'], [1003, 'Jordan', 'Highland Hawks'], [1006, 'Devin', 'Den of Thieves'],
  [1007, 'Cole', 'Cold Front'], [1010, 'Noah', 'Northern Lights'], [1012, 'Owen', 'Old Glory'],
]
const SOUTH: [number, string, string][] = [
  [1002, 'Tyler', 'Crosstown Comets'], [1004, 'Ethan', 'Eastside Express'], [1005, 'Brandon', 'Brimstone FC'],
  [1008, 'Trevor', 'Trojan Horse'], [1009, 'Adam', 'Avalanche'], [1011, 'Ryan', 'Riverside Reign'],
]

export type ReelEmail = { subject: string; from: string; preview: string; html: string }

const strip = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function recapEmail(origin: string): ReelEmail {
  const f = DEMO_RECAP.facts
  const page = `${origin}/leagues/demo/recap/${DEMO_RECAP.year}/${DEMO_RECAP.week}/`
  const links = {
    page,
    share: page,
    unsubscribe: '#',
    account: '#',
    pricing: `${origin}/pricing`,
    newLeague: `${origin}/dashboard/new`,
    league: `${origin}/demo/`,
    join: `${page}#join`,
  }
  const { html } = renderRecapEmail(f, DEMO_RECAP.intro, DEMO_RECAP.subject, links, 'subscriber', null)
  return { subject: DEMO_RECAP.subject, from: 'The Sunday Chronicle', preview: strip(DEMO_RECAP.intro).slice(0, 140), html }
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export async function reportEmail(origin: string): Promise<ReelEmail | { error: string }> {
  const db = createAdminClient()
  const { data: league } = await db.from('leagues').select('id, name, slug, owner_id').eq('id', PAMS).maybeSingle()
  if (!league) return { error: 'pams not found' }
  const r = await loadReportCached(league, null)
  if (r.status !== 'ok') return { error: `no report (${r.status})` }
  const v = r.view

  // Who becomes whom: conference by conference, so the badges still read right.
  const pools = [[...NORTH], [...SOUTH]]
  const names = new Map<string, string>()
  const teams = new Map<string, string>()
  const avatars = new Map<string, string>()
  for (const t of v.teams) {
    const pool = pools[t.div ?? 0]?.length ? pools[t.div ?? 0] : pools.find((p) => p.length)!
    const [id, name, team] = pool.shift()!
    names.set(t.name, name)
    if (t.team) teams.set(t.team, team)
    avatars.set(t.managerId, `${origin}/demo/assets/avatars/${id}.svg`)
  }
  const teamList = [...teams.keys()].sort((a, b) => b.length - a.length)
  const nameList = [...names.keys()].sort((a, b) => b.length - a.length)
  const swapText = (s: string) => {
    let out = s
    for (const t of teamList) out = out.replace(new RegExp(esc(t).replace(/'|’/g, "['’]"), 'g'), teams.get(t)!)
    // A manager's name, but not a player's first name ("Kyle Monangai").
    for (const n of nameList) out = out.replace(new RegExp(`(?<![\\w])${esc(n)}(?![\\w])(?! [A-Z][a-z])`, 'g'), names.get(n)!)
    return out.replaceAll(league.name, 'The Lakeside League').replace(/\bPAMS\b/g, 'LSL')
  }

  const view: ReportView = {
    ...v,
    league: { id: 'demo', name: 'The Lakeside League', slug: 'demo' },
    divisions: v.divisions ? v.divisions.map((_, i) => ['North', 'South', 'East', 'West'][i] ?? `Group ${i + 1}`) : null,
    teams: v.teams.map((t) => ({
      ...t,
      name: names.get(t.name) ?? swapText(t.name),
      team: t.team ? (teams.get(t.team) ?? swapText(t.team)) : null,
      avatar: avatars.get(t.managerId) ?? null,
      next: t.next ? { ...t.next, opponent: names.get(t.next.opponent) ?? swapText(t.next.opponent) } : null,
      comment: t.comment.map(swapText),
    })),
  }

  const page = `${origin}/demo/`
  const links = { page, share: page, unsubscribe: '#', account: '#', pricing: `${origin}/pricing`, league: page, join: page }
  const subject = swapText(reportSubject(view, true))
  const { html } = renderReportEmail(view, subject, links, 'subscriber', true)

  // Nothing from pams may survive: every manager and team name, whole word.
  // Player names are fine (pams has a Kyle, the NFL has Kyle Monangai).
  const text = strip(html)
  const leaked = [...nameList, ...teamList, league.name].filter((n) => new RegExp(`(?<![\\w])${esc(n)}(?![\\w])(?! [A-Z][a-z])`).test(text))
  if (leaked.length) return { error: `pams name in the report email (${leaked.length}), hidden` }
  return { subject, from: 'The Sunday Chronicle', preview: strip(html).slice(0, 140), html }
}
