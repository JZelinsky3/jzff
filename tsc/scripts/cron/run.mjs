#!/usr/bin/env node
// Runs the heavy scheduled ingests on the machine this is started on (GitHub
// Actions, from .github/workflows/cron.yml) instead of on Vercel.
//
//   node scripts/cron/run.mjs refresh            every live league, this season
//   node scripts/cron/run.mjs refresh --backup   only what this week's pass missed
//   node scripts/cron/run.mjs sync-trades        trades only, every live league
//   node scripts/cron/run.mjs cleanup            delete lapsed + abandoned leagues
//   node scripts/cron/run.mjs cleanup --dry-run --list   say which, delete nothing
//
// cleanup's rules are in src/lib/leagueRetention.ts. In the Actions log it
// prints counts only (the repo's logs are public, and these are other
// people's leagues); --list prints the slugs, for running it by hand.
//
// WHY: Vercel's Hobby plan allows 4 hours of Fluid Active CPU a month and
// paused the site for going over on 2026-11-19 and again on 2026-12-21.
// These two jobs walk every live league several times a week; on GitHub's
// machines they cost nothing. The code is the same code the Vercel routes
// run (src/lib/cron/liveJobs.ts), bundled here with esbuild.
//
// After writing, the leagues that changed are posted to /api/cron/bust/ so
// Vercel drops their cached almanac. That call is tiny; the rebuild happens
// on the next visit, as after any sync.
//
// Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET,
// SITE_URL (default https://thesundaychronicle.app), LIFETIME_USER_IDS (tier
// checks), YAHOO_CLIENT_ID / YAHOO_CLIENT_SECRET (only for Yahoo leagues).
//
// Exit code is non-zero when the job throws, so the workflow aborts the rest
// of its chain the same way an HTTP error did. A failed cache bust only warns.

import { build } from 'esbuild'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

const [job, ...flags] = process.argv.slice(2)
if (job !== 'refresh' && job !== 'sync-trades' && job !== 'cleanup') {
  console.error('usage: run.mjs refresh [--backup] | sync-trades | cleanup [--dry-run] [--list]')
  process.exit(2)
}
for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'CRON_SECRET']) {
  if (!process.env[key]) {
    console.error(`${key} is not set`)
    process.exit(1)
  }
}
const siteUrl = (process.env.SITE_URL || 'https://thesundaychronicle.app').replace(/\/$/, '')

// Bundle src/lib/cron/{liveJobs,cleanup}.ts with their @/ imports resolved through
// tsconfig paths, `next/cache` swapped for the stub, and npm packages left
// external. The bundle is written inside node_modules so node resolves those
// packages from the project, the same as the app does.
const outfile = path.join(root, 'node_modules', '.cache', 'tsc-cron', 'jobs.mjs')
await build({
  stdin: {
    contents: "export * from './src/lib/cron/liveJobs'\nexport * from './src/lib/cron/cleanup'\n",
    resolveDir: root,
    loader: 'ts',
    sourcefile: 'cron-entry.ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile,
  tsconfig: path.join(root, 'tsconfig.json'),
  packages: 'external',
  alias: { 'next/cache': path.join(here, 'next-cache-stub.mjs') },
  logLevel: 'warning',
})

const jobs = await import(pathToFileURL(outfile).href)

async function bust(leagues) {
  if (leagues.length === 0) {
    console.log('cache bust: nothing changed, nothing to bust')
    return
  }
  const res = await fetch(`${siteUrl}/api/cron/bust/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.CRON_SECRET}` },
    body: JSON.stringify({ leagues }),
  })
  const text = await res.text()
  console.log(`cache bust: HTTP ${res.status} ${text.slice(0, 300)}`)
  // Not fatal: the data is already written, and the cached pages still age
  // out on their own (BUNDLE_TTL_S). Failing here would abort the recaps that
  // come next in the chain over a cache that is merely slow to refresh.
  if (!res.ok) console.log(`::warning::cache bust failed with HTTP ${res.status}; changed leagues refresh when their cache expires`)
}

const t0 = Date.now()
if (job === 'refresh') {
  const backup = flags.includes('--backup')
  const { touchedLeagues, results, skippedDetail, ...summary } = await jobs.refreshLiveSources({ backup })
  console.log(JSON.stringify({ job, backup, ...summary }))
  for (const r of results) {
    if (!r.ok) console.log(`  FAILED ${r.source}: ${r.error}`)
    else if (r.warnings?.length) console.log(`  ${r.source}: ${r.warnings.length} warning(s): ${r.warnings.slice(0, 3).join(' | ')}`)
  }
  const reasons = {}
  for (const s of skippedDetail) reasons[s.reason] = (reasons[s.reason] ?? 0) + 1
  console.log(`  skipped: ${JSON.stringify(reasons)}`)
  await bust(touchedLeagues)
} else if (job === 'cleanup') {
  const dryRun = flags.includes('--dry-run')
  const { deleted, regraced, errors } = await jobs.cleanupLeagues({ dryRun })
  const count = (reason) => deleted.filter((d) => d.reason === reason).length
  console.log(JSON.stringify({
    job, dryRun, lapsed: count('lapsed'), abandoned: count('abandoned'),
    regraced: regraced.length, errors: errors.length,
  }))
  if (flags.includes('--list')) {
    for (const d of deleted) console.log(`  ${dryRun ? 'would delete' : 'deleted'} ${d.reason.padEnd(9)} ${d.platform.padEnd(7)} ${d.slug}`)
    for (const r of regraced) console.log(`  owner back on a plan, date cleared: ${r}`)
  }
  for (const e of errors) console.log(`  ERROR ${e}`)
  if (!dryRun) await bust(deleted.map((d) => d.id))
  if (errors.length) process.exit(1)
} else {
  const { year, results, skipped, changedLeagues } = await jobs.syncLiveTrades()
  const failed = results.filter((r) => !r.ok)
  console.log(JSON.stringify({
    job, season: year, synced: results.length - failed.length, total: results.length,
    skipped: skipped.length, leaguesWithNewTrades: changedLeagues.length,
  }))
  for (const r of failed) console.log(`  FAILED ${r.source}: ${r.error}`)
  await bust(changedLeagues)
}
console.log(`done in ${Math.round((Date.now() - t0) / 1000)}s`)
// supabase-js can hold sockets open; don't wait on them.
process.exit(0)
