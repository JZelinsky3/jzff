// Does this request carry a Supabase login at all?
//
// @supabase/ssr stores the session as `sb-<project-ref>-auth-token`, split
// into `.0`, `.1`… chunks when it is large, plus a `-code-verifier` cookie
// mid-login. No such cookie means no session, so there is nothing for
// auth.getUser() to find. Skipping the client entirely for those requests
// (bots and signed-out readers, nearly all almanac traffic) saves work on
// the Hobby plan's CPU allowance. Anything that looks like one still goes
// through the full check.
export function hasSupabaseAuthCookie(cookies: Array<{ name: string }>): boolean {
  return cookies.some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'))
}
