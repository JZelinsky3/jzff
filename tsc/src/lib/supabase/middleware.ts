import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { hasSupabaseAuthCookie } from '@/lib/supabase/authCookie'

// Exact-match public paths (the parent landing/auth pages + standalone
// public sections). Trailing slashes are stripped by the normalization
// step below before comparison, so list them without trailing slash.
// /hub (the Clubhouse) is browsable signed-out — guests get a Login button
// in the masthead and a guest view of each wing; write APIs under /api/hub/
// (promote) enforce auth in their own handlers.
// /api/view is the mobile/desktop view toggle — signed-out visitors on the
// public landing must be able to flip to the desktop layout, so it can't be
// behind the auth gate.
// `/review` and `/api/review` are the end-of-testing feedback form. The email
// hands every tester a star link (/review?r=4&src=email); most of them read it
// on a phone with no session, so the gate turned all five stars into a login
// bounce and the whole send collected zero responses. The handler takes an
// anonymous submission by design — user_id is nullable.
// `/api/attribution` is posted from the root layout on every page, including
// public ones, so most calls arrive signed out. The handler no-ops without a
// session; the point of exempting it is to return a clean JSON no-op instead
// of bouncing a fetch() to the login page as HTML.
// `/api/visit` is the once-per-session presence ping, posted from the root
// layout on every page for the same reason /api/attribution is: most of those
// calls arrive signed out, and the handler no-ops rather than bouncing a
// fetch() to the login page as HTML. `/api/bookmarks/nudge` logs the "save
// this league" card's steps, which guests see most.
const PUBLIC_PATHS = ['/', '/login', '/auth/callback', '/pricing', '/about', '/guides', '/demo', '/demo-m', '/old', '/hub', '/api/view', '/privacy', '/terms', '/gameday', '/new', '/games', '/review', '/api/review', '/api/attribution', '/api/visit', '/api/visit/league', '/api/bookmarks/nudge']
// /api/cron/ is reached by Vercel's cron infra (no Supabase session); the
// route handler itself enforces auth via the CRON_SECRET bearer header.
// /api/stripe/webhook is hit by Stripe; the handler verifies the request
// using STRIPE_WEBHOOK_SECRET. Other /api/stripe/* routes (checkout, portal)
// still require an authenticated user and stay middleware-gated.
// `/data/` holds the shared static JSON used by every public almanac (e.g.
// `public/data/fantasy_ranks/<profile>/<year>.json`). It MUST be reachable
// without auth — visitors to /leagues/<slug>/draft fetch from here, and the
// gate would otherwise 302 them to /login and break the Steal/Bust panels
// for anyone not signed in.
// `/api/og/` serves Open Graph card images for shareable almanac pages
// (e.g. rivalry detail). They MUST be reachable without auth — Twitter,
// Facebook, iMessage, Discord etc. crawl them with no session cookies.
// `/api/leagues/` covers GET-public reads used by the public almanac pages
// (Trade Desk Settings drawer for non-commish viewers, Analyzer roster
// loader, etc.). Write routes inside this prefix (sync, grade-trades,
// trades-theme, trade-desk/settings POST, ...) still enforce owner/editor
// auth inside their own handlers — bypassing the middleware redirect just
// keeps an unauthenticated GET from being bounced to /login as HTML.
// `/api/mock-board` is the Mock Room's player board (league-agnostic
// redraft values) — the almanac page fetching it is public.
// `/api/support` is the Support widget's inbox — league members browsing a
// public almanac are usually signed out and must still be able to send a
// note. The handler has its own honeypot + throttle.
// `/see/` is the share hub's public landing pages. They exist to be sent to
// people who have no account, so a /login bounce would defeat the point.
// The index that lists them (/admin/share) is NOT public — it sits behind
// the same site-admin gate as the rest of /admin.
// `/games/` and `/api/games/` are the Games Page. The whole point of the
// site-wide pool is that anyone can play without an account, so a /login
// bounce would defeat it. League pools are still gated — the deal handler
// checks that the league published its almanac (or that the caller owns it)
// before it hands over anyone's roster history.
// `/ballot/`, `/goat/` and `/exam/` are the offseason link-outs. Each is
// addressed by a share token and handed to eleven people who have no account,
// so a /login bounce is not a hardening, it is the feature failing. Anything
// new of that shape has to be added here or the link dies silently: the build
// succeeds, the route exists, and every visitor lands on the login page.
// `/recap/` and `/api/recap/` are the weekly recap email's unsubscribe page,
// its one-click endpoint, and the Resend webhook. Mail clients POST the
// one-click request with no session, and people unsubscribe from a phone's
// mail app, not a signed-in browser. Both handlers check a signed token or a
// webhook signature themselves.
// `/old/` used to be here for the original hand-built JZ Fantasy Football
// site. That tree was 137 MB of logo PNGs riding along in every deployment
// for a page nothing linked to, so it moved to tsc/archive/old (still in
// git, no longer served). Nothing answers on /old/ now, so the exemption
// went with it.
const PUBLIC_PREFIXES = ['/leagues/', '/pams-template/', '/demo/', '/demo-m/', '/data/', '/design/', '/guides/', '/about/', '/pricing/', '/api/cron/', '/api/og/', '/api/stripe/webhook', '/api/leagues/', '/api/mock-board', '/api/support', '/hub/', '/api/hub/', '/see/', '/games/', '/api/games/', '/ballot/', '/goat/', '/exam/', '/recap/', '/api/recap/', '/friends/', '/api/friends']

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  // No login cookie means no session to find or refresh: skip the Supabase
  // client for bots and signed-out readers. The gate below still applies.
  if (!hasSupabaseAuthCookie(request.cookies.getAll())) {
    return gate(request, null, response)
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  return gate(request, user, response)
}

function gate(request: NextRequest, user: unknown, response: NextResponse): NextResponse {
  // Normalize: trailingSlash:true in next.config means most paths have a
  // trailing slash. Strip it (except for root) so PUBLIC_PATHS comparisons
  // like `/login` still match a request to `/login/`.
  const raw = request.nextUrl.pathname
  const path = raw.length > 1 ? raw.replace(/\/$/, '') : raw
  const isPublic =
    PUBLIC_PATHS.some((p) => path === p || path.startsWith('/auth/')) ||
    PUBLIC_PREFIXES.some((p) => path.startsWith(p))

  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('next', path)
    return NextResponse.redirect(url)
  }

  return response
}
