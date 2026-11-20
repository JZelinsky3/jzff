import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

// Static demo trees under /public that are browsed with directory URLs
// (/demo/, /demo/seasons/, ...). Vercel's static layer resolves those to
// <dir>/index.html in production, but `next dev` does no index resolution
// for /public, so the same URLs 404 locally. Rewriting here keeps dev and
// prod serving identical paths.
const STATIC_INDEX_TREES = /^\/(demo|demo-m|old)(\/|$)/

// Within those trees these pages are flat files (standings.html,
// records.html, managers/all-time.html, managers/visualizer.html) rather than
// directories with an index. The shared almanac nav links to them with clean
// URLs (/demo/standings, /demo/managers/all-time), which the live league route
// resolves via a .html fallback but the static demo can't — the clean URL would
// rewrite to <name>/index.html and 404. Map it to the sibling file.
//
// all-time + visualizer were added 2026-07-29: the demo's two Special
// Collection panels have linked them with clean URLs since the 2026-07-21
// resync, so /demo/managers/all-time and /demo/managers/visualizer were both
// live 404s. The mobile More sheet now links all-time the same way.
const STATIC_FLAT_PAGES = /\/(standings|records|all-time|visualizer)\/?$/

// Fully public static trees: no session lookup, no /login bounce, whatever the
// file extension. The draft day board is opened on twelve managers' own phones
// on draft night and none of them have a TSC account, so every asset under it
// has to serve credential-less. The matcher below only exempts html/image/xml
// extensions, which left .js, .css and .json redirecting to /login and broke
// the board entirely.
const PUBLIC_STATIC_TREES = /^\/(draftday)(\/|$)/

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (PUBLIC_STATIC_TREES.test(pathname)) {
    // `next dev` does no directory-index resolution for /public, so /draftday/
    // would 404 locally while working on Vercel. Rewrite it to match prod.
    if (!/\.[a-z0-9]+$/i.test(pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = pathname.replace(/\/?$/, '/index.html')
      return NextResponse.rewrite(url)
    }
    return NextResponse.next()
  }

  if (STATIC_INDEX_TREES.test(pathname) && !/\.[a-z0-9]+$/i.test(pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = STATIC_FLAT_PAGES.test(pathname)
      ? pathname.replace(/\/?$/, '').replace(STATIC_FLAT_PAGES, '/$1.html')
      : pathname.replace(/\/?$/, '/index.html')
    return NextResponse.rewrite(url)
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    // Skip middleware for static files served from /public — images,
    // sitemap.xml, robots.txt, llms.txt, and the Google site-verification
    // HTML file. Without `xml|txt|html` here the unauth middleware was
    // intercepting /sitemap.xml + /robots.txt and bouncing them through
    // /login, so search engines saw the login page instead of the file.
    // `webmanifest` keeps the PWA manifest installable — browsers fetch it
    // credential-less, and a /login bounce breaks home-screen install.
    // `json` covers the almanac's data/*.json, /data/ and the demo trees, all
    // public. Proxy runs before Vercel's CDN, so without this every cached
    // data file still cost a function call for the session lookup. The one
    // private .json (/manager/<slug>/data/) checks the user in its own handler.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|xml|txt|html|webmanifest|json)$).*)',
  ],
}
