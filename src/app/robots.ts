import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/sitemap'
import { LOCALES, localePath } from '@/lib/i18n'

const PRIVATE = [
  '/api/',
  '/admin',
  '/library',
  '/lists',
  '/shelf/',
  '/search',
  '/statistics',
  '/notifications',
  '/messages',
  '/friends',
  '/welcome',
  '/librarian',
  '/librarians',
  '/suggestions',
  '/calendar',
  '/u/*/edit',
  '/u/*/library',
]

// Everything public (home, discover, about, legal, /b, /m, /p, /list, /series,
// /franchise, /u profiles) is crawlable; personal/admin app routes and the API
// are not. /api/og/ stays open so search engines and link previews can fetch
// generated social cards.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/api/og/'],
        // The same private routes under each locale prefix (/ru/library, /ro/library, …).
        disallow: PRIVATE.flatMap((p) => LOCALES.map((l) => localePath(p, l))),
      },
    ],
    // /sitemap.xml is rewritten to /sitemaps/index.xml (next.config.ts).
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
