import type { MetadataRoute } from 'next'

// Replaces the old static public/robots.txt (a public file and an app-route
// robots.ts can't coexist — Next fails the build on the conflict).
//
// /league/ (private management UI) stays disallowed; /leagues/ (the public
// almanacs) is crawlable and enumerated in sitemap.ts. The named AI crawlers
// get an explicit allow — most fetch by default, but a clear signal removes
// any ambiguity about showing up in training sets + real-time retrieval.
//
// Bytespider (ByteDance) and CCBot (Common Crawl) are shut out entirely
// since 2026-11-20. Both only collect training data, neither sends readers,
// and every almanac page they walk is a function call. That was the month
// the Hobby account ran out of CPU and Vercel paused the site.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/dashboard', '/league/', '/account', '/auth/'],
      },
      {
        userAgent: [
          'GPTBot',
          'ClaudeBot',
          'anthropic-ai',
          'PerplexityBot',
          'Google-Extended',
        ],
        allow: '/',
      },
      {
        userAgent: ['Bytespider', 'CCBot'],
        disallow: '/',
      },
    ],
    sitemap: 'https://thesundaychronicle.app/sitemap.xml',
  }
}
