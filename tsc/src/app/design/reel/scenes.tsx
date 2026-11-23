'use client'

// The beats that aren't a page: the cold opens, setting up a league, the
// phone edition, the two emails and the closes. Each is drawn from the beat's
// clock (useBeatT) and pinned to the narration with anchors, so it plays the
// same live, paused, or a frame at a time.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BindingPreview } from '@/app/dashboard/new/new-archive-studio'
import type { ArchiveDraft } from '@/app/dashboard/new/add-league-form'
import type { PlatformKey } from '@/lib/platformStatus'
import type { Cam, FilmId, PageBeat, Pen, SceneBeat, Tap } from './films'
import { at as anchorAt, type Anchor } from './timing'
import { FRAME, PHONE_SCREEN, PHONE_SLOT, PageDirector, StatusBar, STATUS_H, dressFrame, easeOut, span, useBeatT, whenSettled, type Slot } from './engine'
import type { ReelEmail } from './emails'

type Emails = { recap: ReelEmail | null; report: ReelEmail | { error: string } | null }

const anchors = (b: SceneBeat) => (a: Anchor) => anchorAt(b, a)
const k = (n: number) => n.toLocaleString('en-US')
const css = (o: Record<string, string | number>) => o as React.CSSProperties

export function Scene({ beat, film, emails }: { beat: SceneBeat; film: FilmId; emails: Emails }) {
  switch (beat.scene) {
    case 'open':
      return <Open beat={beat} />
    case 'press':
      return <Press beat={beat} />
    case 'phones':
      return <Phones beat={beat} />
    case 'inbox':
      return <Inbox beat={beat} email={emails.recap} />
    case 'report':
      return <Report beat={beat} email={emails.report} />
    case 'live-open':
      return <LiveOpen beat={beat} />
    case 'close':
    case 'live-close':
      return <Close beat={beat} live={film === 'season'} />
    default:
      return null
  }
}

/** The nameplate: the paper's name between two rules that draw outwards. */
function Nameplate({ t, at, line }: { t: number; at: number; line?: React.ReactNode }) {
  const p = span(t, at, 900, easeOut)
  const r = span(t, at + 350, 900)
  return (
    <div className="rl-plate" style={css({ opacity: p, transform: `scale(${0.94 + 0.06 * p})` })}>
      <span className="rl-plate-rule" style={css({ transform: `scaleX(${r})` })} />
      <h1>
        The Sunday <em>Chronicle.</em>
      </h1>
      <span className="rl-plate-rule rl-plate-rule--2" style={css({ transform: `scaleX(${r})` })} />
      {line}
    </div>
  )
}

// ── Film one ─────────────────────────────────────────────────────────

/** A line that sets itself quickly, a word every 45ms: on screen in well
    under a second, so it reads ahead of the voice rather than waiting on it. */
function Quick({ text, from, t }: { text: string; from: number; t: number }) {
  return (
    <>
      {text.split(' ').map((w, i) => {
        const p = span(t, from + i * 45, 300, easeOut)
        return (
          <span key={i} className="rl-qw" style={css({ opacity: p, transform: `translateY(${(1 - p) * 12}px)` })}>
            {w}{' '}
          </span>
        )
      })}
    </>
  )
}

/** The champions' pennants, strung across the top of the opening board. */
const PENNANTS = [
  { y: 2019, who: 'Marcus', c: '#6f5d33' },
  { y: 2020, who: 'Ethan', c: '#7d3b22' },
  { y: 2021, who: 'Tyler', c: '#3b4b60' },
  { y: 2022, who: 'Jordan', c: '#3d5b35' },
  { y: 2023, who: 'Marcus', c: '#77683f' },
  { y: 2024, who: 'Devin', c: '#5b3e68' },
  { y: 2025, who: 'Cole', c: '#6c5623' },
]

/** One keepsake on the opening board: it drops onto the desk in turn, and
    lifts off it when the voice names it. */
function Keep({ t, i, at, lift, dim, x, y, w, r, children, className }: { t: number; i: number; at: number; lift: number; dim: number; x: number; y: number; w: number; r: number; children: React.ReactNode; className?: string }) {
  const land = span(t, at + i * 170, 520, easeOut)
  return (
    <div
      className={`rl-keep ${className ?? ''}`}
      style={css({
        left: x,
        top: y,
        width: w,
        opacity: land * (1 - dim * 0.55),
        zIndex: lift > 0.01 ? 20 : 10 + i,
        transform: `translateY(${(1 - land) * -26 - lift * 10}px) rotate(${r * (0.4 + 0.6 * land) * (1 - lift * 0.6)}deg) scale(${1.1 - 0.1 * land + lift * 0.07})`,
        filter: `drop-shadow(0 ${18 + lift * 18}px ${26 + lift * 18}px rgba(0, 0, 0, ${0.5 + lift * 0.2}))`,
      })}
    >
      {children}
    </div>
  )
}

/** Film one's open: the whole almanac as one board of keepsakes, in the
    first two seconds, beside the promise; each piece lifts as it's named. */
function Open({ beat }: { beat: SceneBeat }) {
  const t = useBeatT()
  const A = anchors(beat)
  const plate = A('3')
  // Who is being named right now, from the second line.
  const named = [
    { key: 'paper', at: A('1:front') },
    { key: 'plate', at: A('1:record') },
    { key: 'trophy', at: A('1:trophy') },
    { key: 'file', at: A('1:file') },
  ]
  const until = A('1$') + 500
  const on = t < until ? named.filter((n) => t >= n.at - 100).at(-1)?.key : undefined
  const lift = (k: string) => (on === k ? span(t, named.find((n) => n.key === k)!.at - 100, 300, easeOut) : 0)
  const dim = (k: string) => (on && on !== k ? 1 : 0) * span(t, named[0].at - 100, 300)
  const push = span(t, A('2') - 300, A('3') - A('2') + 600)
  const fade = span(t, plate - 300, 600)
  const head = 1 - span(t, A('2') - 250, 300)
  const head2 = span(t, A('2') - 150, 350) * (1 - fade)
  const items = ['The front page', 'The record book', 'The trophy room', 'The manager file']
  return (
    <div className="rl-open rl-kept">
      <div className="rl-kept-l" style={css({ opacity: 1 - fade })}>
        <span className="rl-kick" style={css({ opacity: span(t, 100, 400) })}>
          ★ Your fantasy league ★
        </span>
        <h1 style={css({ opacity: head })}>
          <Quick text="Every season your league has ever played," from={150} t={t} />
          <span className="rl-kept-turn">
            <Quick text="turned into" from={600} t={t} />
            <em style={css({ opacity: span(t, 760, 320, easeOut) })}>this.</em>
          </span>
        </h1>
        <h1 className="rl-kept-h2" style={css({ opacity: head2 })}>
          <Quick text="Built from your league's own history." from={A('2') - 150} t={t} />
        </h1>
        <ul className="rl-kept-list">
          {items.map((it, i) => {
            const at = named[i].at - 100
            return (
              <li key={it} data-on={on === named[i].key ? '' : undefined} style={css({ opacity: span(t, at, 300) })}>
                <i />
                {it}
              </li>
            )
          })}
        </ul>
      </div>

      <div className="rl-board" style={css({ opacity: 1 - fade * 0.65, filter: `blur(${fade * 4}px)`, transform: `scale(${1 + push * 0.05})` })}>
        <svg className="rl-bunting" viewBox="0 0 720 150" style={css({ opacity: span(t, 120, 500) })}>
          <path d="M6 18 Q 360 70 714 18" fill="none" stroke="#b08d4f" strokeWidth="2" />
          {PENNANTS.map((p, i) => {
            const x = 60 + i * 100
            const y = 18 + 52 * (1 - Math.pow((x - 360) / 354, 2))
            const d = span(t, 150 + i * 80, 420, easeOut)
            return (
              <g key={p.y} transform={`translate(${x} ${y}) rotate(${(x - 360) / 60})`} style={css({ opacity: d })}>
                <path d="M-34 0 H34 V64 L0 88 L-34 64 Z" fill={p.c} stroke="rgba(255,230,180,.35)" />
                <text y="30" textAnchor="middle" className="rl-bunting-y">
                  {p.y}
                </text>
                <text y="47" textAnchor="middle" className="rl-bunting-w">
                  {p.who.toUpperCase()}
                </text>
                <text y="66" textAnchor="middle" className="rl-bunting-s">
                  ★
                </text>
              </g>
            )
          })}
        </svg>

        <Keep t={t} i={0} at={250} lift={lift('paper')} dim={dim('paper')} x={34} y={170} w={360} r={-2.5}>
          <div className="rl-k-paper">
            <div className="rl-k-paper-row">
              <span>Vol. II · No. 391</span>
              <span>★ ★ ★</span>
              <span>Week 9, 2019</span>
            </div>
            <b className="rl-k-paper-name">
              The Sunday <em>Chronicle.</em>
            </b>
            <span className="rl-k-paper-ed">The Lakeside League Edition</span>
            <span className="rl-k-paper-kick">Unlucky · From the Stacks</span>
            <b className="rl-k-paper-head">
              <em>Sam</em> scores 173.35 and loses anyway.
            </b>
            <p>Sam put up 173.35 points and still walked out beaten. Dave somehow had 180.89.</p>
          </div>
        </Keep>

        <Keep t={t} i={1} at={250} lift={lift('plate')} dim={dim('plate')} x={418} y={176} w={286} r={2}>
          <div className="rl-k-plate">
            <span className="rl-k-plate-kick">Plate 1 of 8 · Highest single-week score</span>
            <b>188.74</b>
            <span className="rl-k-plate-who">
              <em>Brandon</em>, untouchable
            </span>
            <span className="rl-k-stamp">★ League record · Certified</span>
          </div>
        </Keep>

        <Keep t={t} i={2} at={250} lift={0} dim={on ? 1 * span(t, named[0].at - 100, 300) : 0} x={556} y={360} w={150} r={5}>
          <div className="rl-k-card">
            <div className="rl-k-card-top">
              <span>QB</span>
              <i>2021</i>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="https://sleepercdn.com/content/nfl/players/4984.jpg" alt="" />
            <b>Josh Allen</b>
            <span>QB1 that season</span>
            <span className="rl-k-card-pts">489.7 pts</span>
          </div>
        </Keep>

        <Keep t={t} i={3} at={250} lift={lift('trophy')} dim={dim('trophy')} x={410} y={388} w={150} r={-3}>
          <div className="rl-k-medal">
            <span className="rl-k-medal-ring">Champion · 2025</span>
            <b>VII</b>
            <span className="rl-k-medal-team">Cold Front</span>
          </div>
        </Keep>

        <Keep t={t} i={4} at={250} lift={lift('file')} dim={dim('file')} x={60} y={448} w={320} r={1.6}>
          <div className="rl-k-file">
            <span className="rl-k-file-crest">M</span>
            <div>
              <b>Marcus.</b>
              <span>2019 to 2025 · 7 seasons · 110 games</span>
              <span className="rl-k-file-rec">69-29-0 · 2 titles</span>
            </div>
            <span className="rl-k-file-stamp">Active member</span>
          </div>
        </Keep>

        <Keep t={t} i={5} at={250} lift={0} dim={on ? span(t, named[0].at - 100, 300) : 0} x={330} y={580} w={360} r={-1.5}>
          <div className="rl-k-fight">
            <span className="rl-k-fight-kick">Rivalry II · The Hammer and the Hawk</span>
            <div>
              <b>
                8 <i>Marcus</i>
              </b>
              <em>vs</em>
              <b>
                <i>Jordan</i> 1
              </b>
            </div>
          </div>
        </Keep>
      </div>

      {t > plate - 200 && (
        <Nameplate
          t={t}
          at={plate - 100}
          line={
            <span className="rl-kick rl-plate-line" style={css({ opacity: span(t, plate + 900, 700) })}>
              ★ The Almanac · Every season, on the record ★
            </span>
          }
        />
      )}
    </div>
  )
}

// Setting up: the real "binding press" from /dashboard/new, worked by hand.

/** The platforms the film shows: the two that import today, and Yahoo,
    which is on its way back. NFL.com is gone for good, so it isn't shown. */
const PLATES: { key: PlatformKey; name: string; sub: string; soon?: boolean }[] = [
  { key: 'sleeper', name: 'Sleeper', sub: 'Username or ID' },
  { key: 'espn', name: 'ESPN', sub: 'League ID' },
  { key: 'yahoo', name: 'Yahoo', sub: 'Coming soon', soon: true },
]

const typed = (s: string, t: number, from: number, ms: number) => s.slice(0, Math.round(s.length * Math.max(0, Math.min(1, (t - from) / ms))))

/** Seasons, newest first, the way the walk-back finds them. */
const VOLUMES = [
  { y: 2025, champ: 'Cole', c: '#c9a24e' },
  { y: 2024, champ: 'Devin', c: '#9b7fc0' },
  { y: 2023, champ: 'Marcus', c: '#d9bf86' },
  { y: 2022, champ: 'Jordan', c: '#7fa772' },
  { y: 2021, champ: 'Tyler', c: '#7f9cc4' },
  { y: 2020, champ: 'Ethan', c: '#d28468' },
  { y: 2019, champ: 'Marcus', c: '#d9bf86' },
]
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

function Press({ beat }: { beat: SceneBeat }) {
  const t = useBeatT()
  const A = anchors(beat)
  const root = useRef<HTMLDivElement>(null)

  const espnAt = A('1:ESPN')
  const sleeperAt = A('1:finds')
  const typeAt = A('1:every')
  const searchAt = A('1:username')
  const pickAt = A('2:Pick')
  const urlAt = A('2:address')
  const bindAt = A('3') - 250
  const shelfAt = A('3:walks')

  const platform: ArchiveDraft['platform'] = t >= espnAt && t < sleeperAt ? 'espn' : 'sleeper'
  const username = typed('lakeside_commish', t, typeAt, 1300)
  const searching = t >= searchAt && t < searchAt + 700
  const results = t >= searchAt + 700
  const picked = t >= pickAt
  const name = picked ? 'The Lakeside League' : ''
  const slug = t < urlAt ? (picked ? 'the-lakeside-league' : '') : typed('lakeside', t, urlAt + 250, 650) || (t < urlAt + 250 ? 'the-lakeside-league' : '')
  const slugStatus: ArchiveDraft['slugStatus'] = !picked ? 'idle' : t < pickAt + 500 || (t >= urlAt && t < urlAt + 1300) ? 'checking' : 'available'
  const binding = t >= bindAt

  const draft: ArchiveDraft = {
    platform,
    externalId: picked ? '1180364795473584128' : '',
    name,
    slug,
    slugStatus,
    abbreviation: picked ? 'LSL' : '',
    divisionCount: picked ? 2 : 0,
    divisionTerm: 'division',
    divisionNames: picked ? ['North', 'South'] : [],
    leagueFound: picked,
  }

  // The leaf scrolls down to whatever's being filled in.
  const leafY = Math.round(t < pickAt ? 0 : lerpTo(t, pickAt, bindAt - 600, 0, 210, 360))

  // The cursor goes where the hand goes.
  const hits: { at: number; sel: string }[] = [
    { at: espnAt, sel: '[data-plat="espn"]' },
    { at: sleeperAt, sel: '[data-plat="sleeper"]' },
    { at: typeAt - 200, sel: '#rl-user' },
    { at: searchAt, sel: '#rl-search' },
    { at: pickAt, sel: '#rl-row' },
    { at: urlAt, sel: '#rl-slug' },
    { at: bindAt, sel: '#rl-bind' },
  ]
  // Measured from the real controls each frame and placed by hand, like the
  // page director's cursor, so the scene never sets state while it draws.
  const cursor = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current
    const frame = el?.closest('.rl-frame') as HTMLElement | null
    if (!el || !frame || !cursor.current || !ring.current) return
    const fr = frame.getBoundingClientRect()
    const sc = fr.width / FRAME.w
    let cur = { x: 1040, y: 760 }
    let tap: { x: number; y: number; p: number } | null = null
    for (const h of hits) {
      const target = el.querySelector(h.sel)
      if (!target || t < h.at - 700) break
      const r = target.getBoundingClientRect()
      const to = { x: (r.left - fr.left) / sc + Math.min(r.width / 2, 70), y: (r.top - fr.top) / sc + r.height / 2 }
      const m = span(t, h.at - 650, 650)
      cur = { x: cur.x + (to.x - cur.x) * m, y: cur.y + (to.y - cur.y) * m }
      if (t >= h.at && t < h.at + 420) tap = { ...to, p: span(t, h.at, 420, easeOut) }
    }
    cursor.current.style.opacity = t > espnAt - 900 && t < shelfAt - 200 ? '1' : '0'
    cursor.current.style.transform = `translate(${cur.x}px, ${cur.y}px)`
    ring.current.style.opacity = tap ? String(1 - tap.p) : '0'
    if (tap) ring.current.style.transform = `translate(${tap.x}px, ${tap.y}px) scale(${0.4 + tap.p * 1.2})`
  })
  const deskOut = span(t, shelfAt - 200, 700)

  return (
    <div className="rl-press" ref={root}>
      <div className="rl-press-desk" style={css({ opacity: (1 - deskOut) * span(t, 0, 700), transform: `translateY(${(1 - span(t, 0, 900, easeOut)) * 30}px) scale(${1 - deskOut * 0.05})` })}>
        <div className="rl-press-hero">
          <span className="rl-kick">★ New archive ★</span>
          <h2>
            Begin a <em>chronicle.</em>
          </h2>
        </div>
        <div className="rl-press-sheet">
          <div className="dc-press">
            <div className="dc-press-main rl-press-main">
              <div className="dc-press-page" style={css({ transform: `translateY(${-leafY}px)` })}>
                <header className="dc-press-page-head">
                  <span className="dc-press-page-kicker">✦ The front matter ✦</span>
                  <h2 className="dc-press-page-title">
                    Write the opening <em>pages.</em>
                  </h2>
                  <p className="dc-press-page-sub">Four short passages. The press binds the rest.</p>
                </header>
                <div className="dc-form">
                  <Chapter num="§" title="Choose the press">
                    <div className="dc-plat-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                      {PLATES.map((p) => (
                        <span key={p.key} data-plat={p.key} className={`dc-plat${platform === p.key ? ' is-on' : ''}${p.soon ? ' is-off' : ''}`}>
                          <span className="dc-plat-name">{p.name}</span>
                          <span className="dc-plat-sub">{p.sub}</span>
                        </span>
                      ))}
                    </div>
                  </Chapter>
                  <Chapter num="Ch. I" title="Locate the manuscript">
                    {platform === 'sleeper' ? (
                      <div className="dc-field">
                        <label className="dc-label">Sleeper username</label>
                        <div style={{ display: 'flex', gap: '.5rem' }}>
                          <span id="rl-user" className="dc-input mono" style={{ flex: 1 }}>
                            {username || <span style={{ opacity: 0.45 }}>your_sleeper_handle</span>}
                            {t > typeAt - 200 && t < searchAt && <i className="rl-caret" />}
                          </span>
                          <span id="rl-search" className="dc-btn-ghost">
                            {searching ? 'Searching…' : 'Search'}
                          </span>
                        </div>
                        <span className="dc-checkbox-hint">
                          We&apos;ll list every Sleeper league you&apos;ve been in from 2020 to now, deduped by history chain. Pick one. We&apos;ll walk every prior season automatically.
                        </span>
                        {results && (
                          <div style={{ marginTop: '.75rem', display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
                            {[
                              { id: 'rl-row', name: 'The Lakeside League', yrs: '2020–2025', n: 12 },
                              { id: undefined, name: 'Work League 2025', yrs: '2025', n: 10 },
                            ].map((lg) => (
                              <span
                                key={lg.name}
                                id={lg.id}
                                className="rl-pick-row"
                                data-on={picked && lg.id ? '' : undefined}
                              >
                                <span style={{ flex: 1, minWidth: 0 }}>
                                  <span style={{ display: 'block', fontWeight: 600 }}>{lg.name}</span>
                                  <span style={{ display: 'block', fontFamily: 'var(--mono)', fontSize: '.7rem', opacity: 0.6, letterSpacing: '.05em' }}>
                                    {lg.yrs} · {lg.n} teams
                                  </span>
                                </span>
                                <span style={{ color: 'var(--gold)', fontFamily: 'var(--mono)', fontSize: '.7rem' }}>→</span>
                              </span>
                            ))}
                          </div>
                        )}
                        {picked && (
                          <p className="dc-form-ok" style={{ margin: '.5rem 0 0' }}>
                            Loaded &quot;The Lakeside League&quot; (2025) · 2 divisions.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="dc-field">
                        <label className="dc-label">League ID</label>
                        <span className="dc-input mono">
                          <span style={{ opacity: 0.45 }}>47847</span>
                        </span>
                        <span className="dc-checkbox-hint">
                          From your ESPN URL: <span style={{ fontFamily: 'var(--mono)' }}>fantasy.espn.com/football/league?leagueId=<strong>47847</strong></span>. Playoff config is read automatically from ESPN&apos;s API.
                        </span>
                      </div>
                    )}
                  </Chapter>
                  <Chapter num="Ch. II" title="The title page">
                    <div className="dc-field">
                      <label className="dc-label">League name (optional)</label>
                      <span className="dc-input">{name || <span style={{ opacity: 0.45 }}>Auto-filled from the platform</span>}</span>
                    </div>
                    {name && (
                      <div className="dc-field">
                        <label className="dc-label">League URL</label>
                        <span id="rl-slug" className="dc-input mono" style={{ position: 'relative', paddingLeft: '4.4rem' }}>
                          <span style={{ position: 'absolute', left: '.7rem', color: 'var(--cream-mute)', fontSize: '.8rem' }}>/league/</span>
                          {slug}
                          {t >= urlAt && t < urlAt + 1000 && <i className="rl-caret" />}
                          <span style={{ position: 'absolute', right: '.8rem', color: slugStatus === 'available' ? 'var(--gold)' : 'var(--cream-mute)' }}>
                            {slugStatus === 'checking' ? '…' : slugStatus === 'available' ? '✓' : ''}
                          </span>
                        </span>
                        <span className="dc-checkbox-hint">{slugStatus === 'available' ? 'Available.' : slugStatus === 'checking' ? 'Checking…' : 'Auto-filled from your league name. Edit if you like.'}</span>
                      </div>
                    )}
                    <div className="dc-field">
                      <label className="dc-label">Abbreviation (optional)</label>
                      <span className="dc-input mono">{draft.abbreviation || <span style={{ opacity: 0.45 }}>PAMS</span>}</span>
                    </div>
                  </Chapter>
                  <Chapter num="✦" title="The binding">
                    <span id="rl-bind" className="dc-btn dc-btn-block" style={{ opacity: picked ? 1 : 0.45 }}>
                      {binding ? 'Binding…' : picked ? 'Bind this volume' : 'Pick a league first'}
                    </span>
                  </Chapter>
                </div>
              </div>
            </div>
            <BindingPreview draft={draft} />
          </div>
        </div>
      </div>

      {t > shelfAt - 300 && <Shelf t={t} A={A} />}

      <div className="rl-cursor rl-cursor--scene" ref={cursor}>
        <svg viewBox="0 0 24 24" width="26" height="26">
          <path d="M5 3l14 8.5-6.2 1.3 3.6 7-2.6 1.3-3.6-7L5 18.2z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="rl-ripple" ref={ring} />
    </div>
  )
}

function lerpTo(t: number, a: number, b: number, y0: number, y1: number, y2: number): number {
  if (t < a) return y0
  if (t < b) return y0 + (y1 - y0) * span(t, a, 700)
  return y1 + (y2 - y1) * span(t, b, 700)
}

function Chapter({ num, title, children }: { num: string; title: string; children: React.ReactNode }) {
  return (
    <section className="dc-msc">
      <header className="dc-msc-head">
        <span className="dc-msc-num">{num}</span>
        <span className="dc-msc-title">{title}</span>
        <span className="dc-msc-rule" aria-hidden />
      </header>
      <div className="dc-msc-body">{children}</div>
    </section>
  )
}

/** The walk-back: seasons land on the shelf newest first, then bind into one. */
function Shelf({ t, A }: { t: number; A: (a: Anchor) => number }) {
  const first = A('3:every')
  const counted = A('3:played')
  const bind = A('3:binds')
  const b = span(t, bind, 1100)
  const push = span(t, bind + 1700, 1500)
  return (
    <div className="rl-shelf" style={css({ opacity: span(t, first - 500, 500), transform: `scale(${1 + push * 0.35})`, filter: `blur(${push * 1.5}px)` })}>
      <span className="rl-kick rl-shelf-kick" style={css({ opacity: 1 - b })}>
        ★ Walking back through every season ★
      </span>
      <div className="rl-shelf-row" style={css({ gap: `${18 * (1 - b)}px` })}>
        {[...VOLUMES].reverse().map((v, i) => {
          const n = 6 - i
          const p = span(t, first + n * 240, 520, easeOut)
          return (
            <div key={v.y} className="rl-spine" style={css({ opacity: p, transform: `translateY(${(1 - p) * -60}px)` })}>
              <span className="rl-spine-vol">Vol. {ROMAN[i]}</span>
              <b>{v.y}</b>
              <span className="rl-spine-chip" style={css({ background: v.c })}>{v.champ}</span>
              <span className="rl-spine-star">★</span>
            </div>
          )
        })}
        <div className="rl-bind-band" style={css({ transform: `scaleX(${b})` })}>
          <span>
            The Lakeside <em>League.</em>
          </span>
        </div>
      </div>
      <div className="rl-shelf-floor" />
      <div className="rl-shelf-count" style={css({ opacity: span(t, counted - 200, 500) * (1 - b * 0.4) })}>
        {[
          [7, 'Seasons'],
          [644, 'Games'],
          [1290, 'Draft picks'],
          [17, 'Managers'],
        ].map(([n, l], i) => (
          <span key={l as string}>
            <b>{k(Math.round((n as number) * span(t, counted + i * 120, 900, easeOut)))}</b> {l}
          </span>
        ))}
      </div>
    </div>
  )
}

// ── Phones ───────────────────────────────────────────────────────────

/** A phone body around a screen at (x, y, w, h) in frame px. */
function PhoneBody({ x, y, w, h, tilt = 0, children, style }: { x: number; y: number; w: number; h: number; tilt?: number; children?: React.ReactNode; style?: React.CSSProperties }) {
  const pad = Math.round(w * 0.04)
  return (
    <div className="rl-phone" style={css({ left: x - pad, top: y - pad, width: w + pad * 2, height: h + pad * 2, padding: pad, borderRadius: w * 0.16, transform: `rotate(${tilt}deg)`, ...style })}>
      <div className="rl-phone-screen" style={css({ borderRadius: w * 0.12 })}>
        {children}
      </div>
      <span className="rl-phone-island" style={css({ width: w * 0.3, height: w * 0.075, top: pad + w * 0.03 })} />
    </div>
  )
}

const MOBILE_PAGES = [
  { p: '', label: 'Home', speed: 0.09, delay: 2600 },
  { p: 'standings', label: 'Standings', speed: 0.12, delay: 1900 },
  { p: 'records', label: 'The Record Book', speed: 0.1, delay: 2300 },
]

function Phones({ beat }: { beat: SceneBeat }) {
  const t = useBeatT()
  const frames = useRef<(HTMLIFrameElement | null)[]>([])
  const W = 236
  const H = 512
  const SB = 26
  const s = W / 390
  useEffect(() => {
    frames.current.forEach((f, i) => {
      const win = f?.contentWindow
      if (!win) return
      dressFrame(f)
      const m = MOBILE_PAGES[i]
      win.scrollTo(0, Math.max(0, t - m.delay) * m.speed)
    })
  })
  const xs = [262, 522, 782]
  return (
    <div className="rl-phones">
      <div className="rl-phones-cap" style={css({ opacity: span(t, 200, 700) })}>
        <span className="rl-kick">Every Page · Phone Edition</span>
        <h2>
          Made for the <em>phone.</em>
        </h2>
      </div>
      {MOBILE_PAGES.map((m, i) => {
        const p = span(t, 300 + i * 220, 900, easeOut)
        const tilt = (i - 1) * 3.5
        return (
          <PhoneBody key={m.p} x={xs[i]} y={150 + Math.abs(i - 1) * 26} w={W} h={H} tilt={tilt} style={css({ opacity: p, translate: `0 ${(1 - p) * 80}px` })}>
            <StatusBar h={SB} />
            <iframe
              ref={(el) => void (frames.current[i] = el)}
              src={`/design/reel/m/?p=${m.p}`}
              title={m.label}
              tabIndex={-1}
              onLoad={(e) => dressFrame(e.currentTarget)}
              style={css({ top: SB, width: 390, height: Math.round((H - SB) / s), transform: `scale(${s})`, transformOrigin: '0 0' })}
            />
          </PhoneBody>
        )
      })}
      <span className="rl-said" style={css({ opacity: span(t, anchorAt(beat, '0:thumb'), 500) })}>
        Its own layout, not the desktop shrunk down.
      </span>
    </div>
  )
}

// ── Email on a phone, driven like a page ─────────────────────────────

/** An iframe on the phone screen, run by the same director as a page beat. */
function DirectedScreen({ beat, spec, src, srcDoc, from, style }: { beat: SceneBeat; spec: { cam: Cam[]; taps?: Tap[]; pens?: Pen[] }; src?: string; srcDoc?: string; from: number; style?: React.CSSProperties }) {
  const t = useBeatT()
  const ifr = useRef<HTMLIFrameElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const notes = useRef<HTMLDivElement>(null)
  const cursor = useRef<HTMLDivElement>(null)
  const ripple = useRef<HTMLDivElement>(null)
  const [ok, setOk] = useState(false)
  const dir = useRef<PageDirector | null>(null)
  const tNow = useRef(0)
  const geo: Slot = PHONE_SLOT
  const pseudo = useMemo<PageBeat>(
    () => ({ ...beat, kind: 'page', phone: true, url: '', show: '', kick: '', title: ['', ''], card: { look: 'deck', dek: '', items: [] }, cam: spec.cam, taps: spec.taps, pens: spec.pens }),
    [beat, spec]
  )
  useEffect(() => {
    if (!ok || !ifr.current || !svg.current || !notes.current || !cursor.current || !ripple.current) return
    dir.current = new PageDirector(pseudo, ifr.current, geo, { svg: svg.current, notes: notes.current, cursor: cursor.current, ripple: ripple.current }, () => {})
    // Draw straight away: a paused clock won't render this again.
    if (tNow.current >= from) dir.current.frame(tNow.current)
    return () => {
      dir.current?.dispose()
      dir.current = null
    }
  }, [ok, pseudo, geo, from])
  useLayoutEffect(() => {
    tNow.current = t
    if (t >= from) dir.current?.frame(t)
  })
  return (
    <>
      <div className="rl-win rl-win--phone" data-state="on" style={css({ left: geo.x, top: geo.y, width: geo.w, height: geo.h, animation: 'none', ...style })}>
        <iframe
          ref={ifr}
          src={src}
          srcDoc={srcDoc}
          title="email"
          tabIndex={-1}
          style={css({ width: geo.vw, height: geo.vh, transform: `scale(${geo.s})` })}
          onLoad={(e) => whenSettled(e.currentTarget, () => setOk(true))}
        />
      </div>
      <svg className="rl-ink" width={FRAME.w} height={FRAME.h} ref={svg} />
      <div className="rl-notes" ref={notes} />
      <div className="rl-ripple" ref={ripple} />
      <div className="rl-cursor" ref={cursor}>
        <svg viewBox="0 0 24 24" width="26" height="26">
          <path d="M5 3l14 8.5-6.2 1.3 3.6 7-2.6 1.3-3.6-7L5 18.2z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      </div>
    </>
  )
}

/** The lock screen and the notification that opens the email. */
function LockScreen({ t, notifyAt, openAt, day, date, title, body }: { t: number; notifyAt: number; openAt: number; day: string; date: string; title: string; body: string }) {
  const g = PHONE_SCREEN
  const n = span(t, notifyAt, 600, easeOut)
  const open = span(t, openAt, 650)
  if (open >= 1) return null
  return (
    <div className="rl-lock" style={css({ left: g.x, top: g.y, width: g.w, height: g.h, transform: `translateY(${-open * g.h}px)`, opacity: 1 - open * 0.3 })}>
      <span className="rl-lock-day">{day}</span>
      <b className="rl-lock-time">7:02</b>
      <span className="rl-lock-date">{date}</span>
      <div className="rl-notif" style={css({ opacity: n, transform: `translateY(${(1 - n) * -26}px) scale(${0.96 + n * 0.04})` })}>
        <span className="rl-notif-app">
          <i>SC</i> The Sunday Chronicle <em>now</em>
        </span>
        <b>{title}</b>
        <span>{body}</span>
      </div>
    </div>
  )
}

function Inbox({ beat, email }: { beat: SceneBeat; email: ReelEmail | null }) {
  const t = useBeatT()
  const A = anchors(beat)
  const notifyAt = A('1:inbox')
  const openAt = A('1:record')
  const paperAt = A('3:tap') + 300
  const spec = useMemo(
    () => ({
      cam: [
        { at: 0, to: 0 },
        { at: '2:Final', to: 'Final scores', pad: 20, dur: 1300 },
        { at: '2:marks', to: 'Odds and ends', pad: 20, dur: 1300 },
        { at: '2:coming', to: 'Coming up', pad: 20, dur: 1200 },
        { at: '3', to: 'Read the full paper', pad: 330, dur: 1000 },
      ] as Cam[],
      taps: [{ at: '3:tap', on: 'Read the full paper' }] as Tap[],
    }),
    []
  )
  const paperSpec = useMemo(() => ({ cam: [{ at: 0, to: 0 }, { at: paperAt + 600, to: 'By the Chronicle staff', pad: 120, dur: 1800 }] as Cam[] }), [paperAt])
  return (
    <div className="rl-mail">
      <div className="rl-mail-copy" style={css({ opacity: span(t, 200, 700) })}>
        <span className="rl-kick">Every Tuesday Morning</span>
        <h2>
          The Weekly <em>Recap.</em>
        </h2>
        <p className="rl-mail-sub">A newspaper about your league, written from its own record book.</p>
        <ul className="rl-mail-list">
          {[
            ['2:Final', 'Final scores'],
            ['2:marks', 'Records that fell'],
            ['2:best', 'Best starts in years'],
            ['2:coming', 'Next week'],
            ['3:full', 'The full paper'],
          ].map(([a, l]) => (
            <li key={l} style={css({ opacity: 0.35 + 0.65 * span(t, A(a), 400) })}>
              <i style={css({ transform: `scaleX(${span(t, A(a), 500)})` })} />
              {l}
            </li>
          ))}
        </ul>
      </div>
      <PhoneBody x={PHONE_SCREEN.x} y={PHONE_SCREEN.y} w={PHONE_SCREEN.w} h={PHONE_SCREEN.h} style={css({ opacity: span(t, 0, 700), translate: `0 ${(1 - span(t, 0, 900, easeOut)) * 60}px` })}>
        <StatusBar h={STATUS_H} light />
      </PhoneBody>
      {email ? (
        t < paperAt + 200 ? (
          <DirectedScreen beat={beat} spec={spec} srcDoc={email.html} from={openAt} style={css({ opacity: span(t, 300, 600) })} />
        ) : (
          <DirectedScreen beat={beat} spec={paperSpec} src={`/leagues/demo/recap/2026/4/`} from={paperAt} />
        )
      ) : null}
      <LockScreen t={t} notifyAt={notifyAt} openAt={openAt} day="Tuesday" date="October 6th" title={email?.subject ?? 'Week 4 in The Lakeside League'} body="Tyler is on a record scoring pace, and Trevor hands Devin their first loss." />
    </div>
  )
}

const REPORT_WEEKS = [4, 6, 9, 11, 13]

function Report({ beat, email }: { beat: SceneBeat; email: ReelEmail | { error: string } | null }) {
  const t = useBeatT()
  const A = anchors(beat)
  const notifyAt = A('0:Progress') - 300
  const openAt = A('0:Thursday') + 200
  const spec = useMemo(
    () => ({
      cam: [
        { at: 0, to: 0 },
        { at: '1:Playoff', to: 'The playoff race', pad: 20, dur: 1300 },
        { at: '1:moved', to: 'The playoff race', pad: -260, dur: 1400 },
        { at: '1:biggest', to: 'Next week', pad: 30, dur: 1200 },
        { at: '1:report', to: 'Grade sheet', pad: 20, dur: 1300 },
      ] as Cam[],
    }),
    []
  )
  const ok = email && !('error' in email)
  const step = REPORT_WEEKS.map((w, i) => span(t, A(`0:${['four', 'six', 'nine', 'eleven', 'thirteen'][i]}`), 380, easeOut))
  return (
    <div className="rl-mail rl-mail--report">
      <div className="rl-mail-copy" style={css({ opacity: span(t, 200, 700) })}>
        <span className="rl-kick">Thursdays · Five Times a Season</span>
        <h2>
          The Progress <em>Report.</em>
        </h2>
        <div className="rl-term">
          <span className="rl-term-rule" style={css({ transform: `scaleX(${span(t, A('0:four') - 200, A('0:thirteen') - A('0:four') + 500)})` })} />
          {REPORT_WEEKS.map((w, i) => (
            <span key={w} className="rl-term-stop" style={css({ left: `${((w - 1) / 13) * 100}%`, opacity: step[i], transform: `translate(-50%, -50%) scale(${0.6 + step[i] * 0.4})` })}>
              <i />
              <b>Wk {w}</b>
            </span>
          ))}
        </div>
        <ul className="rl-mail-list">
          {[
            ['1:Playoff', 'Playoff odds for every team'],
            ['1:moved', 'How they moved'],
            ['1:biggest', 'The biggest game next week'],
            ['1:report', 'A report card for every manager'],
          ].map(([a, l]) => (
            <li key={l} style={css({ opacity: 0.35 + 0.65 * span(t, A(a), 400) })}>
              <i style={css({ transform: `scaleX(${span(t, A(a), 500)})` })} />
              {l}
            </li>
          ))}
        </ul>
      </div>
      <PhoneBody x={PHONE_SCREEN.x} y={PHONE_SCREEN.y} w={PHONE_SCREEN.w} h={PHONE_SCREEN.h} style={css({ opacity: span(t, 0, 700), translate: `0 ${(1 - span(t, 0, 900, easeOut)) * 60}px` })}>
        <StatusBar h={STATUS_H} light />
      </PhoneBody>
      {ok ? <DirectedScreen beat={beat} spec={spec} srcDoc={(email as ReelEmail).html} from={openAt} /> : <div className="rl-missing" style={css({ left: PHONE_SLOT.x, top: PHONE_SLOT.y + 200, width: PHONE_SLOT.w })}>{(email as { error: string } | null)?.error ?? 'No report email'}</div>}
      <LockScreen t={t} notifyAt={notifyAt} openAt={openAt} day="Thursday" date="November 5th" title={ok ? (email as ReelEmail).subject : 'The Progress Report'} body="Playoff odds for every team, and a report card for every manager." />
    </div>
  )
}

// ── Film two ─────────────────────────────────────────────────────────

const TICKER = ['Standings', 'Form', 'Power Rank', 'Matchups', "Pick'ems", 'Records Watch', 'Milestones', 'Best Coach', 'Trade Desk', 'Manager DNA', 'The Weekly', 'The League Cup']

/** One of the two Records Watch trackers in the cold open. */
function Tracker({ kick, who, team, fill, mark, markLabel, now, note, pace }: { kick: string; who: string; team: string; fill: number; mark: number; markLabel: string; now: string; note: string; pace?: number }) {
  return (
    <div className="rl-trk">
      <span className="rl-trk-kick">{kick}</span>
      <b className="rl-trk-who">
        {who} <i>· {team}</i>
      </b>
      <div className="rl-trk-bar">
        <span className="rl-trk-fill" style={css({ width: `${fill * 100}%` })} />
        {pace != null && <span className="rl-trk-pace" style={css({ left: `${fill * 100}%`, width: `${Math.max(0, pace - fill) * 100}%` })} />}
        <span className="rl-trk-mark" style={css({ left: `${mark * 100}%` })}>
          <em>{markLabel}</em>
        </span>
      </div>
      <div className="rl-trk-foot">
        <span>{now}</span>
        <span>{note}</span>
      </div>
    </div>
  )
}

function LiveOpen({ beat }: { beat: SceneBeat }) {
  const t = useBeatT()
  const A = anchors(beat)
  const wk = A('0')
  const up = span(t, A('1') - 350, 900)
  const a = span(t, A('1:Noah') - 100, 700, easeOut)
  const b = span(t, A('2:Tyler') - 100, 700, easeOut)
  const meet = span(t, A('3:play') - 200, 900)
  const out = span(t, A('4:Sunday') - 300, 700)
  const ticket = span(t, A('3:play'), 700, easeOut)
  return (
    <div className="rl-live">
      <div className="rl-live-ground" />
      <div className="rl-ticker">
        <div style={css({ transform: `translateX(${-(t * 0.06) % 1400}px)` })}>
          {[...TICKER, ...TICKER, ...TICKER].map((x, i) => (
            <span key={i}>
              {i % TICKER.length === 0 ? '★ Live · In Season ★' : ''} {x} ·
            </span>
          ))}
        </div>
      </div>
      <div className="rl-wk" style={css({ opacity: span(t, wk - 150, 500) * (1 - out), transform: `translate(-50%, ${-190 * up}px) scale(${1 - 0.55 * up})` })}>
        <span className="rl-live-chip" style={css({ opacity: up })}>
          <i style={css({ opacity: 0.4 + 0.6 * Math.abs(Math.sin(t / 380)) })} /> Live
        </span>
        <h1>
          Week <em>8.</em>
        </h1>
      </div>
      <div className="rl-trks" style={css({ opacity: 1 - out, filter: `blur(${out * 3}px)` })}>
        <div className="rl-trk-slot" style={css({ opacity: a, transform: `translate(${(1 - a) * -40 + meet * 70}px, ${(1 - a) * 20}px)` })}>
          <Tracker kick="On the brink · Longest win streak" who="Noah" team="Northern Lights" fill={(5 / 6) * span(t, A('1:Noah') + 200, 1300, easeOut)} mark={1} markLabel="6 · Ryan, 2023" now="5 straight" note="1 to tie" />
        </div>
        <div className="rl-trk-slot" style={css({ opacity: b, transform: `translate(${(1 - b) * 40 - meet * 70}px, ${(1 - b) * 20}px)` })}>
          <Tracker kick="On pace · Most points, season" who="Tyler" team="Crosstown Comets" fill={0.65 * span(t, A('2:Tyler') + 200, 1300, easeOut)} pace={0.65 + 0.37 * span(t, A('2:pace'), 1100)} mark={0.97} markLabel="1,512.0 · Adam, 2024" now="983.8 through week 7" note="on pace +34" />
        </div>
      </div>
      <div className="rl-gotw" style={css({ opacity: ticket * (1 - out), transform: `translate(-50%, ${(1 - ticket) * 24}px)` })}>
        <span className="rl-gotw-kick">★ Game of the Week · Sunday ★</span>
        <div className="rl-gotw-row">
          <span>
            Northern Lights <i>Noah · 6-1</i>
          </span>
          <b>vs</b>
          <span>
            Crosstown Comets <i>Tyler · 4-3</i>
          </span>
        </div>
      </div>
      {t > A('4:Sunday') - 300 && (
        <Nameplate
          t={t}
          at={A('4:Sunday') - 200}
          line={
            <span className="rl-kick rl-plate-line" style={css({ opacity: span(t, A('4:Sunday') + 800, 700) })}>
              ★ The Live Season · Every week, as it happens ★
            </span>
          }
        />
      )}
    </div>
  )
}

const ALMANAC_NAV = ['Home', 'Standings', 'Managers', 'Seasons', 'Drafts', 'Records', 'Rivalries', 'Live']
const LIVE_NAV = ['Live', 'Matchups', 'Power Rank', "Pick'ems", 'Records', 'Coach', 'Milestones', 'Trades', 'DNA', 'The Cup']

function Close({ beat, live }: { beat: SceneBeat; live: boolean }) {
  const t = useBeatT()
  const A = anchors(beat)
  const l1 = A('1')
  const l2 = A('2')
  const nav = live ? LIVE_NAV : ALMANAC_NAV
  return (
    <div className="rl-close">
      <Nameplate t={t} at={A('0') - 200} />
      <p className="rl-close-line" style={css({ opacity: span(t, l1 - 100, 700), transform: `translateY(${(1 - span(t, l1 - 100, 800, easeOut)) * 12}px)` })}>
        {beat.lines[1]}
      </p>
      <div className="rl-close-nav">
        {nav.map((n, i) => (
          <span key={n} style={css({ opacity: span(t, l1 + 300 + i * 90, 400) })}>
            {n}
          </span>
        ))}
      </div>
      <div className="rl-close-cta" style={css({ opacity: span(t, l2 - 100, 600), transform: `translateY(${(1 - span(t, l2 - 100, 700, easeOut)) * 16}px)` })}>
        <span className="rl-stub">
          <b>thesundaychronicle.app</b>
          <i>Sleeper · ESPN</i>
        </span>
        <span className="rl-close-demo">See a real league, renamed: thesundaychronicle.app/demo</span>
      </div>
    </div>
  )
}
