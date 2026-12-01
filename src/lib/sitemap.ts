import 'server-only'
import { getSitemapPage, type SitemapEntry, type SitemapKind } from './serverApi'

// sitemap.xml is an index of per-kind files (a sitemap holds at most 50,000
// URLs; the API pages at 10,000):
//   /sitemap.xml            → index
//   /sitemaps/static.xml    → home, discover, about, legal
//   /sitemaps/media-1.xml   → books, films, series (/b/<uuid>, /m/<uuid>)
//   /sitemaps/people-1.xml  → authors, directors, cast (/p/<uuid>)
//   /sitemaps/lists-1.xml   → curated lists (/list/<uuid>)

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

const KINDS: SitemapKind[] = ['media', 'people', 'lists']
const CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour

const iso = (unix: number) => new Date(unix * 1000).toISOString()

const xmlEscape = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

export const XML_HEADERS = {
  'Content-Type': 'application/xml; charset=utf-8',
  // Crawlers refetch these a few times a day; let the CDN hold them for an hour.
  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
}

function pathFor(kind: SitemapKind, e: SitemapEntry): string {
  if (kind === 'media') return `/${e.type === 'book' ? 'b' : 'm'}/${e.id}`
  if (kind === 'people') return `/p/${e.id}`
  return `/list/${e.id}`
}

// In-memory cache with in-flight deduplication so /sitemap.xml answers in
// milliseconds instead of re-downloading 30,000 rows from the API on every hit
// (which can push past Google Search Console's fetch timeout).
let indexCache: { xml: string; expiresAt: number } | null = null
let indexInFlight: Promise<string | null> | null = null

async function computeIndex(): Promise<string | null> {
  const now = new Date().toISOString()
  const firstPages = await Promise.all(KINDS.map((kind) => getSitemapPage(kind, 1)))
  if (firstPages.some((p) => !p)) return null

  const files = ['static.xml']
  KINDS.forEach((kind, i) => {
    const first = firstPages[i]!
    if (first.total <= 0) return // never emit an empty <urlset> (invalid per Sitemap 0.9 XSD)
    const pages = Math.ceil(first.total / first.page_size)
    for (let p = 1; p <= pages; p++) files.push(`${kind}-${p}.xml`)
  })
  const items = files
    .map((f) => `  <sitemap><loc>${xmlEscape(`${SITE_URL}/sitemaps/${f}`)}</loc><lastmod>${now}</lastmod></sitemap>`)
    .join('\n')
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>\n`
  indexCache = { xml, expiresAt: Date.now() + CACHE_TTL_MS }
  return xml
}

/** /sitemap.xml: points at the static file and every non-empty page of every
 *  kind. Serves warm cache immediately (refreshing in the background when stale)
 *  and deduplicates concurrent cold fetches. Returns null only on a cold miss
 *  when the API is unreachable. */
export async function buildIndex(): Promise<string | null> {
  const now = Date.now()
  if (indexCache) {
    if (now >= indexCache.expiresAt && !indexInFlight) {
      indexInFlight = computeIndex().finally(() => { indexInFlight = null })
    }
    return indexCache.xml
  }
  if (!indexInFlight) {
    indexInFlight = computeIndex().finally(() => { indexInFlight = null })
  }
  return indexInFlight
}

function urlset(urls: { loc: string; lastmod?: string }[]): string {
  const items = urls
    .map((u) => `  <url><loc>${xmlEscape(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>\n`
}

/** One file of the index, by name ("static.xml", "media-2.xml", …); returns
 *  404/503 for unknown names or unreachable API. */
export async function buildFile(name: string): Promise<{ xml: string } | { status: 404 | 503 }> {
  if (name === 'static.xml') {
    return {
      xml: urlset([
        { loc: `${SITE_URL}/` },
        { loc: `${SITE_URL}/discover` },
        { loc: `${SITE_URL}/about` },
        { loc: `${SITE_URL}/legal/terms` },
        { loc: `${SITE_URL}/legal/privacy` },
      ]),
    }
  }
  const m = name.match(/^(media|people|lists)-(\d+)\.xml$/)
  if (!m) return { status: 404 }
  const kind = m[1] as SitemapKind
  const page = Number(m[2])
  if (page < 1) return { status: 404 }
  const data = await getSitemapPage(kind, page)
  if (!data) return { status: 503 }
  if (data.entries.length === 0) return { status: 404 }
  return {
    xml: urlset(data.entries.map((e) => ({ loc: `${SITE_URL}${pathFor(kind, e)}`, lastmod: iso(e.updated_at) }))),
  }
}
