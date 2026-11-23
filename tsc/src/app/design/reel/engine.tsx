'use client'

// The engine the player and the scenes share: the frame's geometry, the beat
// clock, finding things in a page, the pen, and the director that runs a
// page like a camera. Everything is a function of the beat's clock.

import { createContext, useContext, useSyncExternalStore } from 'react'

/** The top of a phone screen: the time, signal and battery. */
export function StatusBar({ h = 30, light = false }: { h?: number; light?: boolean }) {
  const k = h / 30
  return (
    <div className="rl-status" data-light={light ? '' : undefined} style={{ height: h, fontSize: 12.5 * k, padding: `0 ${20 * k}px` }}>
      <b>7:02</b>
      <svg viewBox="0 0 46 12" width={46 * k} height={12 * k} aria-hidden>
        <rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor" />
        <rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="currentColor" />
        <rect x="10" y="3" width="3" height="9" rx="1" fill="currentColor" />
        <rect x="15" y="0.5" width="3" height="11.5" rx="1" fill="currentColor" />
        <rect x="24.5" y="1" width="18" height="10" rx="3" fill="none" stroke="currentColor" strokeOpacity=".5" />
        <rect x="26.5" y="3" width="12" height="6" rx="1.5" fill="currentColor" />
        <rect x="43.5" y="4.5" width="1.5" height="3" rx=".75" fill="currentColor" fillOpacity=".5" />
      </svg>
    </div>
  )
}
import type { Cam, PageBeat, Pen, Tap } from './films'
import { at as anchorAt, beatMs, cardMs, type Anchor } from './timing'

export const FRAME = { w: 1280, h: 720 }
/** Where a desktop page sits in the frame, and how wide its viewport is. */
const DESK = { x: 64, y: 100, w: 1152, h: 596, vw: 1440 }
/** A phone's screen (the body is drawn 11px outside it), and the page inside
    it, under a status bar so the camera notch never sits on a headline. */
export const PHONE_SCREEN = { x: 806, y: 50, w: 278, h: 620 }
export const STATUS_H = 30
export const PHONE = { x: 806, y: 50 + STATUS_H, w: 278, h: 620 - STATUS_H, vw: 390 }

export type Slot = { x: number; y: number; w: number; h: number; vw: number; vh: number; s: number }
const slot = (b: { x: number; y: number; w: number; h: number; vw: number }): Slot => {
  const s = b.w / b.vw
  return { ...b, s, vh: Math.round(b.h / s) }
}
export const DESK_SLOT = slot(DESK)
export const PHONE_SLOT = slot(PHONE)

// ── The beat clock, for scenes ───────────────────────────────────────

export type Store = { t: number; subs: Set<() => void> }
export const BeatClock = createContext<Store>({ t: 0, subs: new Set() })
/** ms since the current beat started; re-renders the caller every frame. */
export function useBeatT(): number {
  const store = useContext(BeatClock)
  return useSyncExternalStore(
    (fn) => {
      store.subs.add(fn)
      return () => store.subs.delete(fn)
    },
    () => store.t,
    () => 0
  )
}

// ── Finding things in a page ─────────────────────────────────────────

const norm = (s: string) => s.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()

/** On the page and laid out. Opacity doesn't count: sections that fade in
    as they scroll into view are still where the camera needs to go. */
function visible(el: Element): boolean {
  const r = el.getBoundingClientRect()
  // Screen-reader copies are a pixel square; they aren't what the camera wants.
  if (!el.getClientRects().length || (r.width <= 2 && r.height <= 2)) return false
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el)
  return !cs || cs.visibility !== 'hidden'
}

/** The deepest visible element under `root` whose text contains `text`.
    Only small elements are read (a heading with an <em> in it, a cell, a
    button), so a search costs one pass over the page, never the whole text
    of every ancestor. */
function byText(root: Element, text: string): Element | null {
  const want = norm(text)
  const doc = root.ownerDocument
  const walk = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
  // A section's name also sits in jump bars and menus; look past those
  // unless the search is inside one.
  const inNav = !!root.closest('nav, [role=navigation]')
  let best: Element | null = null
  let bestLen = Infinity
  for (let n = walk.currentNode as Element | null; n; n = walk.nextNode() as Element | null) {
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.childElementCount > 8) continue
    const tx = n.textContent ?? ''
    if (tx.length >= bestLen || tx.length < want.length || tx.length > 600) continue
    if (!norm(tx).includes(want) || !visible(n)) continue
    if (!inNav && n.closest('nav, [role=navigation], [aria-hidden=true]')) continue
    best = n
    bestLen = tx.length
  }
  return best
}

export function findIn(doc: Document, spec: string): Element | null {
  let s = spec
  let closest: string | null = null
  const caret = s.lastIndexOf('^')
  if (caret > 0) {
    closest = s.slice(caret + 1)
    s = s.slice(0, caret)
  }
  let el: Element | null = null
  if (s.startsWith('$')) {
    const [css, text] = s.slice(1).split('|')
    let roots: Element[] = []
    try {
      roots = [...doc.querySelectorAll(css)].filter(visible)
    } catch {}
    if (!text) el = roots[0] ?? null
    else for (const r of roots) if ((el = byText(r, text))) break
  } else if (doc.body) el = byText(doc.body, s)
  if (el && closest) el = el.closest(closest) ?? el
  return el
}

// ── Easing and a hand-drawn pen ──────────────────────────────────────

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
export const easeIO = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)
/** 0..1 through a window of time, eased. */
export const span = (t: number, start: number, dur: number, ease = easeIO) => ease(clamp01((t - start) / Math.max(1, dur)))
const lerp = (a: number, b: number, p: number) => a + (b - a) * p

/** A loose ring, the way a pen goes round a number: starts upper left,
    comes back past where it started, never quite closes on itself. */
export function ringPath(cx: number, cy: number, rx: number, ry: number, seed: number): { d: string; len: number } {
  const pts: [number, number][] = []
  const a0 = -Math.PI * 0.82 + Math.sin(seed) * 0.2
  const sweep = Math.PI * 2.16
  const n = 56
  for (let i = 0; i <= n; i++) {
    const f = i / n
    const a = a0 + sweep * f
    const wob = 1 + 0.035 * Math.sin(a * 3 + seed * 1.7) + 0.06 * f
    pts.push([cx + Math.cos(a) * rx * wob, cy + Math.sin(a) * ry * wob * (1 - 0.03 * f)])
  }
  let len = 0
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')
  return { d, len }
}

export function underPath(x0: number, x1: number, y: number, seed: number): { d: string; len: number } {
  const pts: [number, number][] = []
  const n = 24
  for (let i = 0; i <= n; i++) {
    const f = i / n
    pts.push([lerp(x0 - 6, x1 + 8, f), y + Math.sin(f * Math.PI * 2 + seed) * 1.6 - f * 2.5])
  }
  let len = 0
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  return { d: pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(''), len }
}

// ── Into the iframe ──────────────────────────────────────────────────

/** Everything on a page that's for its visitors, not for the film. */
const IFRAME_CSS = `
:root { --demo-strip-h: 0px !important; }
html { scroll-behavior: auto !important; scrollbar-width: none !important; }
::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }
#dc-demo-strip, .dc-demo-strip, #dc-review-nudge, .dc-rev, .tsc-rev, .ls-demo-notice, .dc-follow,
#dc-testing-strip, .m-cup-strip, nextjs-portal, [data-nextjs-toast], #wkToast { display: none !important; }
`

export function dressFrame(frame: HTMLIFrameElement | null) {
  const doc = frame?.contentDocument
  // Not the blank document a frame starts on: the page that replaces it keeps
  // the same window, so anything set up here would outlive it.
  if (!doc?.head || doc.URL === 'about:blank') return
  // Pick'ems asks before you leave with unsent picks; the film never sends them.
  const win = frame?.contentWindow as (Window & { __rlQuiet?: boolean }) | null
  if (win && !win.__rlQuiet) {
    win.__rlQuiet = true
    win.addEventListener('beforeunload', (e) => e.stopImmediatePropagation(), true)
    // A native dialog would stop the film (claiming a name on Pick'ems asks to confirm).
    win.alert = () => {}
    win.confirm = () => true
    win.prompt = () => null
    // The demo's season, manager and rivalry links leave off the .html the
    // static files need, and 404 as clean URLs (on the live demo too). Send a
    // click on one to the real file.
    win.addEventListener(
      'click',
      (e) => {
        const a = (e.target as Element | null)?.closest?.('a')
        if (!a?.getAttribute('href')) return
        const u = new URL(a.getAttribute('href')!, a.ownerDocument.baseURI)
        if (u.origin === win.location.origin && /^\/demo(-m)?\/.+\/(season|manager|rivalry)\/?$/.test(u.pathname)) {
          // Ahead of the page's own handlers, which navigate by script too.
          e.preventDefault()
          e.stopImmediatePropagation()
          win.location.href = `${u.pathname.replace(/\/$/, '')}.html${u.search}`
        }
      },
      true
    )
  }
  if (win) win.onbeforeunload = null
  if (!doc.getElementById('rl-dress')) {
    const st = doc.createElement('style')
    st.id = 'rl-dress'
    st.textContent = IFRAME_CSS
    doc.head.appendChild(st)
  }
  doc.documentElement.classList.remove('m-has-cup')
}

/** Calls back once a page has drawn its data: loaded, fonts in, and no
    "Loading…" placeholder left on screen. Fourteen seconds at most. */
export function whenSettled(frame: HTMLIFrameElement, done: () => void) {
  const t0 = performance.now()
  const check = () => {
    dressFrame(frame)
    const doc = frame.contentDocument
    const text = doc?.body?.innerText ?? ''
    const waiting = !doc || doc.readyState !== 'complete' || /\b(loading|opening the|fetching)\b[^\n]{0,40}(…|\.\.\.)/i.test(text) || text.length < 40
    if (waiting && performance.now() - t0 < 14000) window.setTimeout(check, 150)
    else (doc?.fonts?.ready ?? Promise.resolve()).then(() => window.setTimeout(done, 350))
  }
  check()
}

/** How much of the top of the view is covered by bars that stay put (a
    sticky nav, a jump bar that sticks once you pass it) when the page is
    scrolled to `y`. A bar the target sits in doesn't count. */
function coverAt(doc: Document, y: number, target: Element | null): number {
  const win = doc.defaultView
  if (!win) return 0
  const sy = win.scrollY
  const vw = doc.documentElement.clientWidth
  let cover = 0
  for (const el of doc.body.querySelectorAll('*')) {
    const cs = win.getComputedStyle(el)
    if (cs.position !== 'sticky' && cs.position !== 'fixed') continue
    const r = el.getBoundingClientRect()
    if (r.width < vw * 0.5 || r.height === 0 || r.height > 200 || cs.visibility === 'hidden' || cs.display === 'none') continue
    if (target && (el.contains(target) || target.contains(el))) continue
    if (cs.position === 'fixed') {
      if (r.top < 80) cover = Math.max(cover, r.bottom)
      continue
    }
    const top = parseFloat(cs.top)
    if (Number.isNaN(top) || top > 200) continue
    const stuck = sy > 0 && Math.abs(r.top - top) < 1.5
    const natural = stuck ? sy + top - 1 : r.top + sy
    const parent = el.parentElement?.getBoundingClientRect()
    const parentBottom = parent ? parent.bottom + sy : Infinity
    if (natural <= y + top + 1 && parentBottom > y + top + r.height + 40) cover = Math.max(cover, top + r.height)
  }
  return cover
}

type CamState = { y: number; z: number; f: { x: number; y: number } | null }

export class PageDirector {
  private kfs: (Cam & { t: number; dur: number; to?: string | number })[]
  private targets = new Map<number, CamState>()
  private pens: (Pen & { t: number; until: number; el?: Element | null; seed: number; path: SVGPathElement; noteEl: HTMLDivElement | null })[]
  private taps: (Tap & { t: number; done: boolean; pos?: { x: number; y: number } })[]
  private missing = new Set<string>()
  private covered = new Set<string>()
  private misses = new Map<string, number>()
  private tried = new Map<string, number>()
  private now = 0
  private cam: CamState = { y: 0, z: 1, f: null }
  private T = { x: 0, y: 0, k: 1 }

  constructor(
    private beat: PageBeat,
    private ifr: HTMLIFrameElement,
    private geo: Slot,
    private layer: { svg: SVGSVGElement; notes: HTMLDivElement; cursor: HTMLDivElement; ripple: HTMLDivElement },
    private report: (missing: string[]) => void
  ) {
    // Nothing on the page moves while its title card is up.
    const floor = beat.phone || !beat.card ? 0 : cardMs(beat) + 200
    const A = (a: Anchor) => {
      const t = anchorAt(beat, a)
      return t > 0 ? Math.max(t, floor) : t
    }
    this.kfs = beat.cam.map((c) => ({ ...c, t: A(c.at), dur: c.dur ?? 1200 })).sort((a, b) => a.t - b.t)
    const end = beatMs(beat)
    const ink = beat.light ? '#c2361f' : '#ff5b3f'
    this.pens = (beat.pens ?? []).map((p, i) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('fill', 'none')
      path.setAttribute('stroke', ink)
      path.setAttribute('stroke-width', '3.2')
      path.setAttribute('stroke-linecap', 'round')
      path.setAttribute('stroke-linejoin', 'round')
      path.style.opacity = '0'
      layer.svg.appendChild(path)
      let noteEl: HTMLDivElement | null = null
      if (p.note) {
        noteEl = document.createElement('div')
        noteEl.className = 'rl-note'
        noteEl.style.color = ink
        noteEl.textContent = p.note
        layer.notes.appendChild(noteEl)
      }
      return { ...p, t: A(p.at), until: p.until != null ? A(p.until) : end, seed: i * 2.3 + 1, path, noteEl }
    })
    this.taps = (beat.taps ?? []).map((tp) => ({ ...tp, t: A(tp.at), done: false })).sort((a, b) => a.t - b.t)
  }

  dispose() {
    for (const p of this.pens) {
      p.path.remove()
      p.noteEl?.remove()
    }
    this.layer.cursor.style.opacity = '0'
    this.layer.ripple.style.opacity = '0'
  }

  private get doc() {
    return this.ifr.contentDocument
  }
  private get win() {
    return this.ifr.contentWindow
  }

  /** A target, or null for now. Pages re-render and fade things in, so a
      miss is only reported once it has lasted a second and a half. */
  private find(spec: string): Element | null {
    const doc = this.doc
    // A miss is tried again four times a second, not every frame.
    const last = this.tried.get(spec)
    if (last != null && this.now - last < 250 && this.misses.has(spec)) return null
    this.tried.set(spec, this.now)
    const el = doc ? findIn(doc, spec) : null
    if (el) {
      this.misses.delete(spec)
      return el
    }
    const first = this.misses.get(spec) ?? this.now
    this.misses.set(spec, first)
    if (this.now - first > 1500 && !this.missing.has(spec)) {
      this.missing.add(spec)
      this.report([...this.missing, ...[...this.covered].map((c) => `off screen: ${c}`)])
    }
    return null
  }

  private maxY(): number {
    const doc = this.doc
    if (!doc) return 0
    return Math.max(0, doc.documentElement.scrollHeight - this.geo.vh)
  }

  /** Where a keyframe wants the camera, worked out from the page the first time it's needed. */
  private target(i: number): CamState {
    const hit = this.targets.get(i)
    if (hit) return hit
    const k = this.kfs[i]
    const prev = i > 0 ? this.target(i - 1) : { y: 0, z: 1, f: null }
    let y = prev.y
    let found = true
    const sy = this.win?.scrollY ?? 0
    if (typeof k.to === 'number') y = k.to
    else if (typeof k.to === 'string') {
      const el = this.find(k.to)
      if (el && this.doc) {
        const top = el.getBoundingClientRect().top + sy
        const pad = k.pad ?? 22
        y = top - pad
        // Twice: what's stuck to the top depends on where the page is scrolled.
        for (let i = 0; i < 2; i++) y = top - coverAt(this.doc, Math.max(0, y), el) - pad
      } else found = false
    }
    // Clamped to the page's height only when applied: a page still drawing
    // its data is shorter now than it will be.
    y = Math.max(0, y)
    let f: CamState['f'] = null
    const z = k.z ?? 1
    if (k.f && z !== 1) {
      const el = this.find(k.f)
      if (el) {
        const r = el.getBoundingClientRect()
        f = { x: r.left + r.width / 2, y: r.top + sy + r.height / 2 }
      } else found = false
    } else if (z !== 1) f = prev.f
    const out = { y, z, f }
    // Only a target that was really found is kept; a miss is tried again next frame.
    if (found || this.now > k.t + 1500) this.targets.set(i, out)
    return out
  }

  private stateAt(t: number, upTo: number): CamState {
    let j = -1
    for (let i = 0; i <= upTo && i < this.kfs.length; i++) if (this.kfs[i].t <= t) j = i
    if (j < 0) return { y: 0, z: 1, f: null }
    const tgt = this.target(j)
    if (j === 0) return tgt
    const from = this.stateAt(this.kfs[j].t, j - 1)
    const p = span(t, this.kfs[j].t, this.kfs[j].dur)
    const fc = (s: CamState) => s.f ?? { x: this.geo.vw / 2, y: s.y + this.geo.vh / 2 }
    const a = fc(from)
    const b = fc(tgt)
    return {
      y: lerp(from.y, tgt.y, p),
      z: lerp(from.z, tgt.z, p),
      f: from.f || tgt.f ? { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) } : null,
    }
  }

  /** A point in the page's viewport, in frame px. */
  private toFrame(x: number, y: number) {
    return { x: this.geo.x + this.T.x + x * this.T.k, y: this.geo.y + this.T.y + y * this.T.k }
  }

  frame(t: number) {
    const win = this.win
    const doc = this.doc
    if (!win || !doc) return
    this.now = t
    dressFrame(this.ifr)

    this.fireTaps(t)

    const g = this.geo
    const raw = this.stateAt(t, this.kfs.length - 1)
    const c = (this.cam = { ...raw, y: Math.min(raw.y, this.maxY()) })
    if (Math.abs(win.scrollY - c.y) > 0.5) win.scrollTo(0, c.y)
    const k = g.s * c.z
    const fy = c.f ? c.f.y - c.y : g.vh / 2
    const fx = c.f ? c.f.x : g.vw / 2
    const pull = clamp01((c.z - 1) / 0.5)
    const cx = lerp(fx * g.s, g.w / 2, pull)
    const cy = lerp(fy * g.s, g.h / 2, pull)
    let tx = cx - fx * k
    let ty = cy - fy * k
    tx = Math.min(0, Math.max(g.w - g.vw * k, tx))
    ty = Math.min(0, Math.max(g.h - g.vh * k, ty))
    this.T = { x: tx, y: ty, k }
    this.ifr.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${k.toFixed(5)})`

    this.pensAt(t)
    this.drawCursor(t)
  }

  private pensAt(t: number) {
    const g = this.geo
    for (const p of this.pens) {
      if (t < p.t || t > p.until + 400) {
        p.path.style.opacity = '0'
        if (p.noteEl) p.noteEl.style.opacity = '0'
        continue
      }
      if (!p.el || !p.el.isConnected) p.el = this.find(p.on)
      if (!p.el) continue
      const r = p.el.getBoundingClientRect()
      const a = this.toFrame(r.left, r.top)
      const b = this.toFrame(r.right, r.bottom)
      const inView = b.y > g.y + 10 && a.y < g.y + g.h - 10
      const draw = span(t, p.t, p.mark === 'under' ? 420 : 560, easeOut)
      const fade = 1 - span(t, p.until, 380)
      const pad = (p.pad ?? 7) + 4
      const shape =
        p.mark === 'under'
          ? underPath(a.x, b.x, b.y + 4, p.seed)
          : ringPath((a.x + b.x) / 2, (a.y + b.y) / 2, (b.x - a.x) / 2 + pad + 6, (b.y - a.y) / 2 + pad, p.seed)
      p.path.setAttribute('d', shape.d)
      p.path.style.strokeDasharray = `${shape.len}`
      p.path.style.strokeDashoffset = `${shape.len * (1 - draw)}`
      p.path.style.opacity = inView ? String(fade) : '0'
      if (p.noteEl) {
        const side = p.side ?? 'r'
        const w = p.noteEl.offsetWidth
        const h = p.noteEl.offsetHeight
        const mx = (b.x - a.x) / 2 + pad + 16
        const cxm = (a.x + b.x) / 2
        const cym = (a.y + b.y) / 2
        const pos =
          side === 'r' ? { x: cxm + mx, y: cym - h / 2 }
          : side === 'l' ? { x: cxm - mx - w, y: cym - h / 2 }
          : side === 't' ? { x: cxm - w / 2, y: a.y - pad - h - 6 }
          : { x: cxm - w / 2, y: b.y + pad + 4 }
        p.noteEl.style.transform = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px) rotate(-3deg)`
        p.noteEl.style.opacity = inView ? String(span(t, p.t + 380, 300) * fade) : '0'
      }
    }
  }

  /** Fires any tap that's due. Runs before the camera, since a tab change
      moves what the camera is looking for. */
  private fireTaps(t: number) {
    for (const tp of this.taps) {
      if (t < tp.t) break
      if (!tp.done) tp.done = this.fire(tp) || t > tp.t + 1500
    }
  }

  /** Where a tap's target is right now, in frame px. */
  private tapPoint(tp: Tap): { x: number; y: number } | null {
    if (tp.on.startsWith('@')) return null
    const el = this.find(tp.on)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return this.toFrame(r.left + Math.min(r.width / 2, 60), r.top + r.height / 2)
  }

  /** The cursor glides to where each target is now, on this frame's camera,
      so it lands on the control that's on screen, and rests where it tapped. */
  private drawCursor(t: number) {
    const { cursor, ripple } = this.layer
    const MOVE = 700
    let prev = { x: this.geo.x + this.geo.w * 0.82, y: this.geo.y + this.geo.h + 40 }
    let shown = false
    let ring: { x: number; y: number; p: number } | null = null
    let last = -Infinity
    for (const tp of this.taps) {
      if (tp.on.startsWith('@')) continue
      if (t < tp.t - MOVE - 250) break
      if (!tp.done || !tp.pos) {
        const p = this.tapPoint(tp)
        if (p) tp.pos = p
      }
      const to = tp.pos ?? prev
      const m = span(t, tp.t - MOVE, MOVE)
      cursor.style.transform = `translate(${lerp(prev.x, to.x, m).toFixed(1)}px, ${lerp(prev.y, to.y, m).toFixed(1)}px)`
      shown = true
      last = tp.t
      if (t >= tp.t && t < tp.t + 420) ring = { ...to, p: span(t, tp.t, 420, easeOut) }
      prev = to
    }
    cursor.style.opacity = shown && t < last + 900 ? '1' : '0'
    ripple.style.opacity = ring ? String(1 - ring.p) : '0'
    if (ring) ripple.style.transform = `translate(${ring.x}px, ${ring.y}px) scale(${0.4 + ring.p * 1.2})`
  }

  /** Is the element on screen and not under anything (a sticky bar, the frame's edge)? */
  private onScreen(el: Element): boolean {
    const doc = this.doc
    if (!doc) return false
    const r = el.getBoundingClientRect()
    const cx = r.left + Math.min(r.width / 2, 60)
    const cy = r.top + r.height / 2
    const { k } = this.T
    const g = this.geo
    const x0 = -this.T.x / k
    const y0 = -this.T.y / k
    const x1 = (g.w - this.T.x) / k
    const y1 = (g.h - this.T.y) / k
    if (cx < x0 + 4 || cx > x1 - 4 || cy < y0 + 4 || cy > y1 - 4) return false
    const hit = doc.elementFromPoint(cx, cy)
    return !!hit && (hit === el || el.contains(hit) || hit.contains(el))
  }

  /** Does the tap; false if its target isn't there yet. A tap on something
      the viewer can't see is reported, so it gets fixed rather than faked. */
  private fire(tp: Tap & { t: number }): boolean {
    const win = this.win as unknown as typeof window | null
    if (!win) return false
    if (tp.on === '@reload') {
      win.location.reload()
      this.targets.clear()
      return true
    }
    let el = this.find(tp.on)
    if (!el) return false
    if (!this.onScreen(el) && !this.covered.has(tp.on)) {
      this.covered.add(tp.on)
      this.report([...this.missing, ...[...this.covered].map((c) => `off screen: ${c}`)])
    }
    if (tp.choose != null) {
      if (!(el instanceof win.HTMLSelectElement)) el = el.querySelector('select') ?? el
      if (el instanceof win.HTMLSelectElement) {
        const want = norm(tp.choose)
        const opt = [...el.options].find((o) => norm(o.text).includes(want))
        if (opt) {
          el.value = opt.value
          el.dispatchEvent(new win.Event('input', { bubbles: true }))
          el.dispatchEvent(new win.Event('change', { bubbles: true }))
        }
        return true
      }
    }
    ;(el as HTMLElement).click?.()
    // A tap can change the page's height; the next targets are worked out fresh.
    for (const [i, k] of this.kfs.entries()) if (k.t >= tp.t - 50) this.targets.delete(i)
    return true
  }
}

