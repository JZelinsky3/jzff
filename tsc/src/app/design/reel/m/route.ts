// The demo's phone pages, for the reel's phone frames. /demo-m/ sends any
// desktop browser back to /demo/ (user agent, or the dc_view cookie), and
// setting that cookie would flip every localhost page to the phone tree. This
// serves the same file with the bounce taken out and a <base> so its relative
// links and data files resolve where they always do. Dev only.
//
//   /design/reel/m?p=            the phone front page
//   /design/reel/m?p=records     /demo-m/records.html
//   /design/reel/m?p=rivalries   /demo-m/rivalries/index.html

import { readFile } from 'node:fs/promises'
import path from 'node:path'

export async function GET(req: Request) {
  if (process.env.NODE_ENV === 'production' && !process.env.TSC_REEL) return new Response('Not found', { status: 404 })
  const p = (new URL(req.url).searchParams.get('p') ?? '').replace(/[^a-z0-9/_-]/gi, '').replace(/^\/+|\/+$/g, '')
  const root = path.join(process.cwd(), 'public', 'demo-m')
  const tries = p ? [`${p}.html`, `${p}/index.html`] : ['index.html']
  for (const t of tries) {
    const file = path.join(root, t)
    if (!file.startsWith(root)) break
    try {
      const html = await readFile(file, 'utf8')
      const dir = `/demo-m/${path.dirname(t) === '.' ? '' : `${path.dirname(t)}/`}`
      const out = html
        .replace(/<script>\(function\(\)\{var u=navigator\.userAgent;[\s\S]*?<\/script>/, '')
        .replace(/<head([^>]*)>/i, `<head$1><base href="${dir}">`)
      return new Response(out, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
    } catch {}
  }
  return new Response('Not found', { status: 404 })
}
