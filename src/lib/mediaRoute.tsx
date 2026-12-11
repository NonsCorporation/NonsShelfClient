import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPublicMedia, getPublicCredits, getPublicRating, getPublicRecommendations } from './serverApi'
import { toMediaItem, type BackendMedia } from './mediaMap'
import { loadLocalizations, localizedFor } from './mediaLocalize'
import { mediaJsonLd } from './jsonld'
import MediaOne from '@/screens/MediaOne'
import { LOCALES, OG_LOCALE, type Locale } from './i18n'
import { getLocale, localeUrl, pageUrl, wantedLang } from './seo'
import { isContentLangVariant, isThinMedia, robotsFor } from './thin'

// Shared server-side rendering for the public book (/b) and film (/m) pages.
// Both routes are identical at the data level — the catalog row's `type` drives
// the book/film differences — so they delegate here.
//
// Language: `?lang=xx` (ISO 639-1) renders the page in that language when the
// catalog has a translation — localized og:title/description, JSON-LD and
// visible content (films: alt titles; books: the edition in that language).
// Each language is its own indexable URL, cross-linked with hreflang.

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

// og:locale wants language_TERRITORY; these are the usual defaults per language.
export const OG_LOCALES: Record<string, string> = {
  en: 'en_US', ru: 'ru_RU', de: 'de_DE', fr: 'fr_FR', es: 'es_ES', it: 'it_IT', pt: 'pt_PT',
  ja: 'ja_JP', ko: 'ko_KR', zh: 'zh_CN', ar: 'ar_AR', tr: 'tr_TR', pl: 'pl_PL', nl: 'nl_NL',
  sv: 'sv_SE', da: 'da_DK', fi: 'fi_FI', nb: 'nb_NO', cs: 'cs_CZ', uk: 'uk_UA', ro: 'ro_RO',
}

export type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>

function canonicalPath(m: BackendMedia): string {
  return `/${m.type === 'book' ? 'b' : 'm'}/${m.uuid || m.id}`
}

const BY: Record<Locale, string> = { en: 'by', ru: '—', ro: 'de' }
const ON_SITE: Record<Locale, (name: string, byline?: string) => string> = {
  en: (n, b) => `${n}${b ? ` by ${b}` : ''} on SomeShelf — track it, rate it, and read reviews from friends.`,
  ru: (n, b) => `${n}${b ? ` — ${b}` : ''} на SomeShelf: отмечайте, оценивайте и читайте отзывы друзей.`,
  ro: (n, b) => `${n}${b ? ` de ${b}` : ''} pe SomeShelf — urmărește, notează și citește recenziile prietenilor.`,
}

// Per-page <title>/description/OpenGraph for crawlers and social cards.
export async function buildMediaMetadata(id: string, rawLang?: string | string[]): Promise<Metadata> {
  const locale = await getLocale()
  const m = await getPublicMedia(id)
  if (!m) return { title: 'Not found | SomeShelf', robots: { index: false, follow: false } }

  const [loc, rating] = await Promise.all([loadLocalizations(m, id), getPublicRating(String(m.id))])
  const want = wantedLang(rawLang, locale)
  const localized = localizedFor(m, loc, want)
  const lang = localized ? want : ''

  const name = localized?.title ?? m.title
  const byline = m.type === 'book' ? m.author : m.director
  // Include author/director right in <title> so "Book Title Author" queries match strongly.
  const title =
    m.type === 'book'
      ? `${name}${byline ? ` ${BY[locale]} ${byline}` : ''}${m.year ? ` (${m.year})` : ''} | SomeShelf`
      : `${name}${m.year ? ` (${m.year})` : ''}${byline ? ` — ${byline}` : ''} | SomeShelf`

  // Lead the snippet with the 5-star community score (matching the visible UI) and creator.
  const score = rating.count > 0 ? `★ ${(rating.average / 2).toFixed(1)}/5 (${rating.count})` : ''
  const facts = [score, byline].filter(Boolean).join(' · ')
  const synopsis =
    localized?.description ||
    m.description ||
    ON_SITE[locale](name, byline)
  const description = (facts ? `${facts} — ${synopsis}` : synopsis).slice(0, 165)

  const path = canonicalPath(m)
  const url = pageUrl(path, lang, locale)

  // Horizontal 1200x630 card (cover, title, rating, director/author) rendered by
  // /api/og/media/[id]; the image route itself falls back to a brand card.
  const ogImage = {
    url: `${SITE_URL}/api/og/media/${encodeURIComponent(m.uuid || String(m.id))}${lang ? `?lang=${lang}` : ''}`,
    width: 1200,
    height: 630,
    alt: byline ? `${name} by ${byline}` : name,
  }

  // Every UI language has its own URL (/ru/b/…). Other catalog languages
  // (?lang=ja) keep an English interface, so they stay out of the index and
  // out of the hreflang set; so do pages with no description and no rating.
  const languages: Record<string, string> = {}
  for (const l of LOCALES) languages[l] = localeUrl(path, l)
  languages['x-default'] = localeUrl(path, 'en')
  const noindex = isContentLangVariant(lang) || isThinMedia(localized?.description || m.description, rating.count)

  return {
    title,
    description,
    ...robotsFor(noindex),
    alternates: { canonical: url, languages },
    openGraph: {
      title,
      description,
      url,
      siteName: 'SomeShelf',
      images: [ogImage],
      type: m.type === 'book' ? 'book' : 'website',
      locale: OG_LOCALES[lang || locale] ?? OG_LOCALE[locale],
      alternateLocale: LOCALES
        .filter((l) => l !== (lang || locale) && OG_LOCALES[l])
        .map((l) => OG_LOCALES[l]),
    },
    twitter: { card: 'summary_large_image', title, description, images: [ogImage] },
  }
}

// Server component: fetch public catalog data, emit rich JSON-LD, and render
// the MediaOne screen with that data as its initial state (so SEO content is in
// the server HTML). MediaOne overlays the signed-in user's shelf/rating on the
// client when there's a session.
export default async function MediaRoute({ id, lang: rawLang }: { id: string; lang?: string | string[] }) {
  const locale = await getLocale()
  const media = await getPublicMedia(id)
  if (!media) notFound()

  const [credits, loc, rating, recommendations] = await Promise.all([
    getPublicCredits(id),
    loadLocalizations(media, id),
    getPublicRating(String(media.id)),
    getPublicRecommendations(String(media.id), locale),
  ])

  const want = wantedLang(rawLang, locale)
  const localized = localizedFor(media, loc, want)
  const lang = localized ? want : ''

  const item = toMediaItem(media)
  const url = pageUrl(canonicalPath(media), lang, locale)
  const ldMedia = localized
    ? { ...media, title: localized.title, description: localized.description || media.description }
    : media

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: mediaJsonLd(ldMedia, url, { credits, rating, lang }) }}
      />
      <MediaOne
        ssr
        initialItem={item}
        initialCredits={credits}
        initialEditions={loc.editions}
        initialAltTitles={loc.altTitles}
        initialRecommendations={recommendations}
        initialLang={lang}
        initialEditionId={localized?.editionId}
      />
    </>
  )
}
