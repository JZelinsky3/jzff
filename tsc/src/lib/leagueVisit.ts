// Per-league visit counting, shared by the almanac route's inline script
// and <LeagueVisitPing />. Client-safe: no server imports.

import { LAST_PAGE_KEY } from './signupFrom'

// The browser's anonymous id, kept in localStorage. Same origin for the
// almanac and the React league pages, so one browser is one visitor across
// both.
export const LEAGUE_VISIT_KEY = 'tsc_vid'

// A page view only counts once a person has touched the page: moved the
// mouse, tapped, scrolled with a wheel or finger, or pressed a key. Pinging
// on load counted crawlers that run JavaScript under an ordinary Chrome user
// agent: on 2026-11-08 and again 11-11 one walked every published almanac
// from the sitemap, a fresh browser per page, one view and zero seconds each,
// at a flat rate through the night, and added ~1,000 "people" across ~95
// leagues. A renderer loads the page and leaves; it never sends input.
// `scroll` is left out on purpose, crawlers scroll programmatically to load
// lazy content. isTrusted drops events a script dispatched itself.
export const HUMAN_INPUT_EVENTS = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'] as const

// Calls `fn` once, on the first trusted input while the tab is visible.
// Returns a cleanup that drops the listeners if it never fired.
export function onFirstHumanInput(fn: () => void): () => void {
  if (navigator.webdriver) return () => {}
  let done = false
  const stop = () => {
    for (const t of HUMAN_INPUT_EVENTS) window.removeEventListener(t, handler, true)
  }
  function handler(e: Event) {
    if (done || !e.isTrusted || document.visibilityState !== 'visible') return
    done = true
    stop()
    fn()
  }
  for (const t of HUMAN_INPUT_EVENTS) window.addEventListener(t, handler, { capture: true, passive: true })
  return stop
}

// Inline script for the static almanac pages. Same behaviour as
// LeagueVisitPing (skip when storage is unavailable, wait for human input);
// it can't import onFirstHumanInput, so the gate is written out again here.
export function leagueVisitScript(slug: string): string {
  const s = JSON.stringify(slug).replace(/</g, '\\u003c')
  const events = JSON.stringify(HUMAN_INPUT_EVENTS)
  return (
    `<script>(function(){var v;try{v=localStorage.getItem('${LEAGUE_VISIT_KEY}');` +
    `if(!v){v=crypto.randomUUID?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2));` +
    `localStorage.setItem('${LEAGUE_VISIT_KEY}',v)}localStorage.setItem('${LAST_PAGE_KEY}',location.pathname)}catch(e){return}` +
    `if(navigator.webdriver)return;var E=${events},sent=0;` +
    `function go(e){if(sent||!e.isTrusted||document.visibilityState!=='visible')return;sent=1;` +
    `E.forEach(function(t){removeEventListener(t,go,true)});` +
    `fetch('/api/visit/league',{method:'POST',headers:{'Content-Type':'application/json'},` +
    `body:JSON.stringify({slug:${s},vid:v}),keepalive:true}).catch(function(){})}` +
    `E.forEach(function(t){addEventListener(t,go,{capture:true,passive:true})})})()</script>`
  )
}
