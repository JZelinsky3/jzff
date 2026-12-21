import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { devCacheBust } from '@/lib/devCache'

// Cache bust for writes made OUTSIDE Vercel. scripts/cron/run.mjs runs the
// weekly refresh and the trade sweep on GitHub's machines, where
// revalidateTag can't reach Vercel's data cache or CDN, so it posts the
// leagues it changed here: { "leagues": ["<uuid>", ...] }.
//
// This is deliberately all it does. No reads, no rebuild: the next visitor's
// request rebuilds each league's bundle, the same as after any other sync.
//
// Auth: `Authorization: Bearer ${CRON_SECRET}`, fail closed.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_LEAGUES = 1000

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'body must be JSON' }, { status: 400 })
  }
  const raw = (body as { leagues?: unknown })?.leagues
  if (!Array.isArray(raw) || raw.length > MAX_LEAGUES || !raw.every((x) => typeof x === 'string' && UUID.test(x))) {
    return NextResponse.json({ error: 'leagues must be an array of league ids' }, { status: 400 })
  }
  const leagues = [...new Set(raw as string[])]
  for (const id of leagues) {
    revalidateTag(`league-${id}`, { expire: 0 })
    devCacheBust(id)
  }
  return NextResponse.json({ ok: true, busted: leagues.length })
}
