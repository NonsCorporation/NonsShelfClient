import type { BackendMedia, MediaCredits } from './mediaMap'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

type MediaJsonLdOptions = {
  credits?: MediaCredits
  rating?: { average: number; count: number }
  lang?: string
}

function personNode(name: string, uuid?: string): Record<string, unknown> {
  return {
    '@type': 'Person',
    name,
    ...(uuid ? { url: `${SITE_URL}/p/${uuid}` } : {}),
  }
}

// schema.org structured data for a book/film/series page (@graph with the work
// + BreadcrumbList), serialized safely for <script type="application/ld+json">.
export function mediaJsonLd(
  m: BackendMedia,
  url: string,
  opts: MediaJsonLdOptions = {},
): string {
  const { credits, rating, lang } = opts
  const genres = m.genres?.map((g) => g.name).filter(Boolean) ?? []
  const inLanguage = lang || m.details?.original_language || undefined

  const work: Record<string, unknown> = {
    '@type': m.type === 'book' ? 'Book' : m.type === 'series' ? 'TVSeries' : 'Movie',
    '@id': `${url}#work`,
    name: m.title,
    url,
  }

  if (m.description) work.description = m.description
  if (m.cover_url) work.image = m.cover_url
  if (m.year) work.datePublished = String(m.year)
  if (inLanguage) work.inLanguage = inLanguage
  if (genres.length > 0) work.genre = genres

  if (m.type === 'book') {
    const authors = credits?.authors?.length
      ? credits.authors.map((a) => personNode(a.person.name, a.person.uuid))
      : m.author
        ? [personNode(m.author, m.maker_uuid || undefined)]
        : []
    if (authors.length === 1) work.author = authors[0]
    else if (authors.length > 1) work.author = authors

    if (m.isbn) work.isbn = m.isbn
    if (m.pages) work.numberOfPages = m.pages
  } else {
    const directors = credits?.directors?.length
      ? credits.directors.map((d) => personNode(d.person.name, d.person.uuid))
      : m.director
        ? [personNode(m.director, m.maker_uuid || undefined)]
        : []
    if (directors.length === 1) work.director = directors[0]
    else if (directors.length > 1) work.director = directors

    if (credits?.cast?.length) {
      work.actor = credits.cast.slice(0, 6).map((c) => personNode(c.person.name, c.person.uuid))
    }
    if (m.duration_min && m.type === 'movie') {
      work.duration = `PT${m.duration_min}M`
    }
  }

  // Only emit AggregateRating when there is at least one real community rating,
  // normalized to the 5-star scale visibly shown on the page (Google Rich Results rule).
  if (rating && rating.count > 0 && rating.average > 0) {
    work.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number((rating.average / 2).toFixed(2)),
      bestRating: 5,
      worstRating: 0.5,
      ratingCount: rating.count,
    }
  }

  const breadcrumbs = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'SomeShelf', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Discover', item: `${SITE_URL}/discover` },
      { '@type': 'ListItem', position: 3, name: m.title, item: url },
    ],
  }

  const graph = {
    '@context': 'https://schema.org',
    '@graph': [work, breadcrumbs],
  }

  // Escape "<" so user/catalog text containing "</script>" can't close the tag early.
  return JSON.stringify(graph).replace(/</g, '\\u003c')
}
