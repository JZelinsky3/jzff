'use client'

// The reel player: a fixed 1280x720 frame that plays one beat after another.
//
// A page beat is a real demo page in an iframe, driven like a camera: it
// scrolls to a target, pushes in on one, rings a number in red pen, and taps
// the page's own tabs and buttons. Everything is worked out from the beat's
// clock (ms since it started), never from frame to frame, so a pause holds
// the picture exactly and render.py can step it a frame at a time. Targets
// are found in the page's DOM by text or selector (films.ts), so they land on
// the element wherever the layout puts it.
//
// Iframes are never moved in the DOM (that reloads them): a pool keeps the
// last page, this one and the next two mounted in place, and the active one
// is the one shown. Clocks from timing.ts, so the voice and picture agree.
//
// Space or click plays and pauses, arrows step a beat, R restarts, C toggles
// captions, S opens the script, H hides the controls.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FILMS, type Beat, type Card, type FilmId, type PageBeat } from './films'
import { at as anchorAt, beatMs, cardMs, clock, lineTimes } from './timing'
import { BeatClock, DESK_SLOT, FRAME, PHONE_SCREEN, PHONE_SLOT, PageDirector, StatusBar, STATUS_H, easeOut, span, useBeatT, whenSettled, type Store } from './engine'
import { Scene } from './scenes'
import type { ReelEmail } from './emails'

// ── The player ───────────────────────────────────────────────────────

type Emails = { recap: ReelEmail | null; report: ReelEmail | { error: string } | null }

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  )
}

const pageUrl = (b: PageBeat) => b.url

export function Reel({ film: filmId, emails, opts }: { film: FilmId; emails: Emails; opts: { cc: boolean; fit: boolean; beat: number; t: number; hold: boolean; speed: number } }) {
  const film = FILMS[filmId]
  const beats = film.beats
  const durs = useMemo(() => beats.map(beatMs), [beats])
  const starts = useMemo(() => durs.reduce<number[]>((a, d, i) => [...a, (a[i - 1] ?? 0) + (i ? durs[i - 1] : 0)], []), [durs])
  const total = durs.reduce((s, d) => s + d, 0)

  const [at, setAt] = useState(-1)
  const [run, setRun] = useState(0)
  const [paused, setPaused] = useState(false)
  const [chrome, setChrome] = useState(true)
  const [cc, setCc] = useState(opts.cc)
  const [script, setScript] = useState(false)
  const [missing, setMissing] = useState<Record<string, string[]>>({})
  const [done, setDone] = useState(false)

  // Fit the frame to the window.
  const [scale, setScale] = useState(1)
  useEffect(() => {
    if (!opts.fit) return
    const fit = () => setScale(Math.min((window.innerWidth - 32) / FRAME.w, (window.innerHeight - (chrome ? 120 : 24)) / FRAME.h))
    const id = requestAnimationFrame(fit)
    window.addEventListener('resize', fit)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('resize', fit)
    }
  }, [opts.fit, chrome])

  // The reel's clock: ms played, not counting time paused.
  const clk = useRef({ played: 0, since: 0, paused: false })
  // ?speed=3 runs the clock fast, for checking every tap in a film quickly.
  const speed = opts.speed
  const now = useCallback(() => {
    const c = clk.current
    return (c.played + (c.paused ? 0 : performance.now() - c.since)) * speed
  }, [speed])
  const hold = useCallback((p: boolean) => {
    const c = clk.current
    if (p === c.paused) return
    if (p) c.played += performance.now() - c.since
    else c.since = performance.now()
    c.paused = p
    setPaused(p)
  }, [])

  const beatStart = useRef(0)
  // A deep link's offset into its beat, and when a beat began waiting on its page.
  const startOffset = useRef(0)
  const waitFrom = useRef<number | null>(null)
  const froze = useRef(false)
  const store = useMemo<Store>(() => ({ t: 0, subs: new Set() }), [])
  const frames = useRef(new Map<string, HTMLIFrameElement>())
  const ready = useRef(new Set<string>())
  // Pages whose beat has begun: a page reloaded mid-beat (the Cup replaying its
  // reveal) mustn't send the beat back to the start to wait for it.
  const began = useRef(new Set<string>())
  const director = useRef<{ key: string; d: PageDirector } | null>(null)
  const layer = useRef<{ svg: SVGSVGElement | null; notes: HTMLDivElement | null; cursor: HTMLDivElement | null; ripple: HTMLDivElement | null }>({ svg: null, notes: null, cursor: null, ripple: null })

  const start = useCallback(
    (i = 0, offset = 0) => {
      setDone(false)
      hold(false)
      setRun((r) => r + 1)
      setAt(i)
      beatStart.current = now() - offset
      startOffset.current = offset
      ;(window as unknown as { __reelDone?: boolean }).__reelDone = false
    },
    [hold, now]
  )
  const go = useCallback(
    (i: number) => {
      const n = beats.length
      start(((i % n) + n) % n)
    },
    [beats.length, start]
  )
  const toggle = useCallback(() => {
    if (at < 0 || done) return start()
    hold(!clk.current.paused)
  }, [at, done, hold, start])

  // Deep links: ?beat=4&t=6000 starts the 5th beat 6 seconds in.
  useEffect(() => {
    if (!(opts.beat > 0 || opts.t > 0)) return
    const id = requestAnimationFrame(() => start(Math.min(beats.length - 1, opts.beat), opts.t))
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Pick'ems and The Weekly remember a claimed name in localStorage, which the
  // iframes share with this page. Put back whatever was there before the film.
  const claimed = useRef<Record<string, string | null> | null>(null)
  useEffect(() => {
    try {
      if (!claimed.current) {
        claimed.current = {}
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)
          if (k?.startsWith('dc_pickems_user_')) claimed.current[k] = localStorage.getItem(k)
        }
      }
      const put = () => {
        const was = claimed.current ?? {}
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i)
          if (k?.startsWith('dc_pickems_user_') && !(k in was)) localStorage.removeItem(k)
        }
        for (const [k, v] of Object.entries(was)) if (v != null) localStorage.setItem(k, v)
      }
      put()
      window.addEventListener('pagehide', put)
      return () => {
        put()
        window.removeEventListener('pagehide', put)
      }
    } catch {}
  }, [at])

  const keyOf = (i: number) => `${run}-${i}`

  // One loop: the beat's time, the camera, the scene's clock, and moving on.
  useEffect(() => {
    if (at < 0) return
    let raf = 0
    const beat = beats[at]
    waitFrom.current = null
    const loop = () => {
      raf = requestAnimationFrame(loop)
      if (clk.current.paused) return
      const key = keyOf(at)
      // A page that hasn't loaded holds its beat at the start, a few seconds at most.
      if (ready.current.has(key)) began.current.add(key)
      if (beat.kind === 'page' && !began.current.has(key)) {
        if (waitFrom.current == null) waitFrom.current = now()
        if (now() - waitFrom.current < 15000) beatStart.current = now() - startOffset.current
      }
      const t = now() - beatStart.current
      // ?hold=1 stops the clock on the deep link's moment (for stills), leaving CSS to finish.
      if (opts.hold && !froze.current && t >= startOffset.current && (beat.kind === 'scene' || ready.current.has(key))) {
        froze.current = true
        const c = clk.current
        c.played += performance.now() - c.since
        c.paused = true
      }
      store.t = t
      store.subs.forEach((fn) => fn())
      if (beat.kind === 'page') {
        const frame = frames.current.get(key)
        const l = layer.current
        if (frame && began.current.has(key) && l.svg && l.notes && l.cursor && l.ripple) {
          if (director.current?.key !== key) {
            director.current?.d.dispose()
            director.current = {
              key,
              d: new PageDirector(beat, frame, beat.phone ? PHONE_SLOT : DESK_SLOT, { svg: l.svg, notes: l.notes, cursor: l.cursor, ripple: l.ripple }, (m) =>
                setMissing((x) => {
                  const next = { ...x, [beat.id]: m }
                  ;(window as unknown as { __reelIssues?: unknown }).__reelIssues = next
                  return next
                })
              ),
            }
          }
          director.current.d.frame(t)
        }
      } else if (director.current) {
        director.current.d.dispose()
        director.current = null
      }
      if (t >= durs[at]) {
        if (at + 1 < beats.length) {
          setAt(at + 1)
          beatStart.current = now()
          startOffset.current = 0
        } else {
          hold(true)
          setDone(true)
          ;(window as unknown as { __reelDone?: boolean }).__reelDone = true
        }
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, run])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault()
        toggle()
      } else if (e.key === 'ArrowRight') go(at < 0 ? 0 : at + 1)
      else if (e.key === 'ArrowLeft') go(at < 0 ? 0 : at - 1)
      else if (e.key === 'r' || e.key === 'R') start()
      else if (e.key === 'h' || e.key === 'H') setChrome((c) => !c)
      else if (e.key === 'c' || e.key === 'C') setCc((c) => !c)
      else if (e.key === 's' || e.key === 'S') setScript((s) => !s)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [at, go, start, toggle])

  // Pages to keep mounted: the one before (still leaving), this one, the next two.
  const pool = beats
    .map((b, i) => ({ b, i }))
    .filter(({ b, i }) => b.kind === 'page' && (at < 0 ? i <= 3 : i >= at - 1 && i <= at + 3))

  const beat = at >= 0 ? beats[at] : null
  const lines = beat ? lineTimes(beat) : []

  return (
    <BeatClock.Provider value={store}>
      <div className="rl-room">
        <div className="rl-fit" style={{ width: FRAME.w * scale, height: FRAME.h * scale }}>
          <div className="rl-frame" style={{ transform: `scale(${scale})`, '--ground': beat?.ground ?? '#0b1018', '--card': `${beat?.kind === 'page' && !beat.phone ? cardMs(beat) : 250}ms` } as React.CSSProperties} data-light={beat?.light ? '' : undefined} data-paused={paused ? '' : undefined} onClick={toggle}>
            <div className="rl-ground" />
            <div className="rl-vignette" />

            {beat?.kind === 'scene' && (
              <div key={`s-${run}-${at}`} className="rl-scene">
                <Scene beat={beat} film={filmId} emails={emails} />
              </div>
            )}
            {beat?.kind === 'page' && <PageChrome key={`c-${run}-${at}`} beat={beat} />}

            {pool.map(({ b, i }) => {
              const pb = b as PageBeat
              const g = pb.phone ? PHONE_SLOT : DESK_SLOT
              const key = keyOf(i)
              return (
                <div
                  key={key}
                  className={`rl-win${pb.phone ? ' rl-win--phone' : ''}`}
                  data-state={i === at ? 'on' : i < at ? 'gone' : 'wait'}
                  data-light={pb.light ? '' : undefined}
                  style={{ left: g.x, top: g.y, width: g.w, height: g.h }}
                >
                  <iframe
                    ref={(el) => {
                      if (el) frames.current.set(key, el)
                      else frames.current.delete(key)
                      // Watched from mount as well as onLoad: a page that loads
                      // before the reel hydrates fires load before React listens.
                      if (el && !el.dataset.watched) {
                        el.dataset.watched = '1'
                        whenSettled(el, () => ready.current.add(key))
                      }
                    }}
                    src={pageUrl(pb)}
                    title={pb.name}
                    tabIndex={-1}
                    style={{ width: g.vw, height: g.vh, transform: `scale(${g.s})` }}
                    onLoad={(e) => {
                      // A navigation or reload inside the page: dress it again once it settles.
                      const el = e.currentTarget
                      whenSettled(el, () => ready.current.add(key))
                    }}
                  />
                </div>
              )
            })}

            <svg className="rl-ink" width={FRAME.w} height={FRAME.h} ref={(el) => void (layer.current.svg = el)} />
            <div className="rl-notes" ref={(el) => void (layer.current.notes = el)} />
            <div className="rl-ripple" ref={(el) => void (layer.current.ripple = el)} />
            <div className="rl-cursor" ref={(el) => void (layer.current.cursor = el)}>
              <svg viewBox="0 0 24 24" width="26" height="26">
                <path d="M5 3l14 8.5-6.2 1.3 3.6 7-2.6 1.3-3.6-7L5 18.2z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
            </div>

            {at < 0 && (
              <div className="rl-ready">
                <span className="rl-kick">★ The Sunday Chronicle ★</span>
                <h1>
                  {film.title.split(' ').slice(0, -1).join(' ')} <em>{film.title.split(' ').slice(-1)[0]}.</em>
                </h1>
                <p>{film.sub}</p>
                <p className="rl-ready-go">Click or press space to play</p>
              </div>
            )}

            {cc && beat && <Captions lines={lines} />}
            <div className="rl-grain" />
          </div>
        </div>

        {chrome && (
          <Controls
            film={filmId}
            beats={beats}
            at={at}
            paused={paused || at < 0}
            done={done}
            starts={starts}
            total={total}
            cc={cc}
            onCc={() => setCc((c) => !c)}
            onScript={() => setScript((s) => !s)}
            onToggle={toggle}
            onGo={go}
            onRestart={() => start()}
            missing={missing}
          />
        )}
        {script && <ScriptPanel film={filmId} starts={starts} at={at} onGo={(i) => (go(i), setScript(false))} onClose={() => setScript(false)} />}
      </div>
    </BeatClock.Provider>
  )
}

/** The page's name: big in the middle first, then up into the corner as the page rises. */
function PageChrome({ beat }: { beat: PageBeat }) {
  const [a, b] = beat.title
  if (beat.phone) {
    const g = PHONE_SCREEN
    const pad = 11
    return (
      <>
        <div className="rl-side">
          <span className="rl-kick">{beat.kick}</span>
          <h2>
            {a} <em>{b}</em>
          </h2>
          <p className="rl-side-dek">{beat.card.dek}</p>
          <ol className="rl-side-list">
            {beat.card.items.map((it, i) => (
              <li key={it} style={{ '--i': i } as React.CSSProperties}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                {it}
              </li>
            ))}
          </ol>
          <span className="rl-url">{beat.show}</span>
        </div>
        <div className="rl-bezel" style={{ left: g.x - pad, top: g.y - pad, width: g.w + pad * 2, height: g.h + pad * 2, padding: pad, borderRadius: 46 }}>
          <div className="rl-bezel-screen">
            <StatusBar h={STATUS_H} />
          </div>
          <span className="rl-phone-island" style={{ width: 84, top: pad + 8 }} />
        </div>
      </>
    )
  }
  return (
    <>
      <TitleCard beat={beat} />
      {beat.pops?.length ? <Pops beat={beat} /> : <Cap kick={beat.kick} title={[a, b]} show={beat.show} />}
    </>
  )
}

function Cap({ kick, title, show }: { kick: string; title: [string, string]; show: string }) {
  return (
    <div className="rl-cap">
      <div className="rl-cap-l">
        <span key={kick} className="rl-kick">
          {kick}
        </span>
        <h3 key={title.join(' ')}>
          {title[0]} <em>{title[1]}</em>
        </h3>
      </div>
      <div className="rl-cap-r">
        <span className="rl-mark">
          The Sunday <em>Chronicle.</em>
        </span>
        <span className="rl-url">{show}</span>
      </div>
    </div>
  )
}

/** When a tap opens a new page (a season off the shelf), a short title over
    the window while it loads, and the caption takes the new page's name. */
function Pops({ beat }: { beat: PageBeat }) {
  const t = useBeatT()
  const pops = (beat.pops ?? []).map((p) => ({ ...p, t: anchorAt(beat, p.at) }))
  const last = pops.filter((p) => t >= p.t + 900).at(-1)
  const g = DESK_SLOT
  return (
    <>
      <Cap kick={last?.kick ?? beat.kick} title={last?.title ?? beat.title} show={last?.show ?? beat.show} />
      {pops.map((p) => {
        if (t < p.t || t > p.t + 2100) return null
        const k = span(t, p.t, 280) * (1 - span(t, p.t + 1650, 420))
        const s = span(t, p.t, 700, easeOut)
        return (
          <div key={p.t} className="rl-pop" style={{ left: g.x, top: g.y, width: g.w, height: g.h, opacity: k }}>
            <span className="rl-kick">{p.kick}</span>
            <h2 style={{ transform: `scale(${0.92 + 0.08 * s})` }}>
              {p.title[0]} <em>{p.title[1]}</em>
            </h2>
            {p.line && <p>{p.line}</p>}
          </div>
        )
      })}
    </>
  )
}

/** An item's number and name: "IV|The Steal Sheet", or a plain name numbered in order. */
function item(it: string, i: number): [string, string] {
  const bar = it.indexOf('|')
  return bar > 0 ? [it.slice(0, bar), it.slice(bar + 1)] : [String(i + 1).padStart(2, '0'), it]
}

/** The slide a page opens on: its name, a line, and what's on it, in one of
    four layouts so no two pages in a row introduce themselves the same way.
    It holds through the first line of narration, then lifts as the page rises. */
function TitleCard({ beat }: { beat: PageBeat }) {
  const [a, b] = beat.title
  const c: Card = beat.card
  const title = (
    <h2 className="rl-card-title">
      {a} <em>{b}</em>
    </h2>
  )
  const kick = <span className="rl-kick rl-card-kick">{beat.kick}</span>
  const dek = <p className="rl-card-dek">{c.dek}</p>
  const n = (i: number) => ({ '--i': i, '--n': c.items.length }) as React.CSSProperties
  return (
    <div className={`rl-card rl-card--${c.look}`}>
      {c.look === 'masthead' && (
        <>
          {kick}
          {title}
          <span className="rl-card-rule" />
          <div className="rl-card-band">
            {c.items.map((it, i) => (
              <span key={it} style={n(i)}>
                {item(it, i)[1]}
              </span>
            ))}
          </div>
          {dek}
        </>
      )}
      {c.look === 'contents' && (
        <>
          <div className="rl-card-l">
            {kick}
            {title}
            {dek}
          </div>
          <ol className="rl-card-toc" data-long={c.items.length > 5 ? '' : undefined}>
            <li className="rl-card-toc-head">In this chapter</li>
            {c.items.map((it, i) => {
              const [num, name] = item(it, i)
              return (
                <li key={it} style={n(i)}>
                  <span>{num}</span>
                  <b>{name}</b>
                  <i />
                </li>
              )
            })}
          </ol>
        </>
      )}
      {c.look === 'deck' && (
        <>
          {kick}
          {title}
          {dek}
          <div className="rl-card-chips">
            {c.items.map((it, i) => (
              <span key={it} style={n(i)}>
                <i>{item(it, i)[0]}</i>
                {item(it, i)[1]}
              </span>
            ))}
          </div>
        </>
      )}
      {c.look === 'track' && (
        <>
          <div className="rl-card-head">
            {kick}
            {title}
            {dek}
          </div>
          <div className="rl-card-track">
            <span className="rl-card-line" />
            {c.items.map((it, i) => (
              <span key={it} className="rl-card-stop" style={{ ...n(i), left: `${c.items.length === 1 ? 50 : (i / (c.items.length - 1)) * 100}%` }}>
                <i />
                <b>{item(it, i)[1]}</b>
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function Captions({ lines }: { lines: ReturnType<typeof lineTimes> }) {
  const t = useBeatT()
  const line = lines.find((l) => t >= l.start - 80 && t <= l.end + 350)
  return <div className="rl-cc">{line && <span key={line.start}>{line.text}</span>}</div>
}

function Controls(p: {
  film: FilmId
  beats: Beat[]
  at: number
  paused: boolean
  done: boolean
  starts: number[]
  total: number
  cc: boolean
  onCc: () => void
  onScript: () => void
  onToggle: () => void
  onGo: (i: number) => void
  onRestart: () => void
  missing: Record<string, string[]>
}) {
  const t = useBeatT()
  const n = p.beats.length
  const elapsed = p.at < 0 ? 0 : p.starts[p.at] + Math.min(t, beatMs(p.beats[p.at]))
  const miss = p.at >= 0 ? p.missing[p.beats[p.at].id] : null
  return (
    <>
      <div className="rl-ctl" onMouseDown={(e) => e.preventDefault()}>
        <div className="rl-films">
          {(Object.keys(FILMS) as FilmId[]).map((f, i) => (
            <a key={f} href={`?film=${f}`} data-on={f === p.film ? '' : undefined}>
              {i + 1}. {FILMS[f].title}
            </a>
          ))}
        </div>
        <button type="button" className="rl-btn" onClick={p.onRestart} title="Restart (R)" aria-label="Restart">
          <Icon d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" />
        </button>
        <button type="button" className="rl-btn" onClick={() => p.onGo(p.at - 1)} title="Previous (Left arrow)" aria-label="Previous beat">
          <Icon d="M7 6v12M18 6.5l-8 5.5 8 5.5z" />
        </button>
        <button type="button" className="rl-btn rl-btn--play" onClick={p.onToggle} title="Play or pause (Space)" aria-label={p.paused ? 'Play' : 'Pause'}>
          <Icon d={p.paused || p.done ? 'M8.5 5.5v13l10-6.5z' : 'M9 5.5v13M15 5.5v13'} />
        </button>
        <button type="button" className="rl-btn" onClick={() => p.onGo(p.at + 1)} title="Next (Right arrow)" aria-label="Next beat">
          <Icon d="M17 6v12M6 6.5l8 5.5-8 5.5z" />
        </button>
        <div className="rl-dots">
          {p.beats.map((b, i) => (
            <button
              key={b.id}
              type="button"
              className="rl-dot"
              data-on={i === p.at ? '' : undefined}
              data-miss={p.missing[b.id]?.length ? '' : undefined}
              style={{ flexGrow: beatMs(b) }}
              onClick={() => p.onGo(i)}
              title={`${clock(p.starts[i], false)} · ${b.name}`}
            />
          ))}
        </div>
        <span className="rl-name">
          {p.at < 0 ? 'Ready' : `${String(p.at + 1).padStart(2, '0')} / ${n} · ${p.beats[p.at].name}`}
          <b>
            {' '}
            · {clock(elapsed, false)} / {clock(p.total, false)}
          </b>
          {p.paused && p.at >= 0 && !p.done && <i> · Paused</i>}
        </span>
        <button type="button" className="rl-chip" data-on={p.cc ? '' : undefined} onClick={p.onCc} title="Captions (C)">
          CC
        </button>
        <button type="button" className="rl-chip" onClick={p.onScript} title="Script (S)">
          Script
        </button>
      </div>
      <p className="rl-hint">
        Space plays and pauses · arrows step a beat · R restarts · C captions · S script · H hides this · zoom out the browser if the frame is cut off
        {miss?.length ? <b> · Not found on this page: {miss.join(', ')}</b> : null}
      </p>
    </>
  )
}

function ScriptPanel({ film, starts, at, onGo, onClose }: { film: FilmId; starts: number[]; at: number; onGo: (i: number) => void; onClose: () => void }) {
  const f = FILMS[film]
  return (
    <div className="rl-script" onClick={onClose}>
      <div className="rl-script-in" onClick={(e) => e.stopPropagation()}>
        <header>
          <span className="rl-kick">Narration · {f.title}</span>
          <a href={`/design/reel/script/?film=${film}&format=md`} target="_blank" rel="noreferrer">
            Script (.md)
          </a>
          <a href={`/design/reel/script/?film=${film}&format=srt`} target="_blank" rel="noreferrer">
            Captions (.srt)
          </a>
        </header>
        {f.beats.map((b, i) => (
          <section key={b.id} data-on={i === at ? '' : undefined}>
            <button type="button" onClick={() => onGo(i)}>
              <b>{clock(starts[i])}</b> {b.name}
            </button>
            {lineTimes(b).map((l) => (
              <p key={l.start}>
                <span>{clock(starts[i] + l.start)}</span> {l.text}
              </p>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
