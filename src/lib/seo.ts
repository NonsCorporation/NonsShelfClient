import 'server-only'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import { DEFAULT_LOCALE, LOCALES, LOCALE_HEADER, OG_LOCALE, isLocale, localePath, type Locale } from './i18n'
import { parseLang } from './mediaLocalize'

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

/** The locale of the current request's URL (set by src/proxy.ts); English when unprefixed. */
export async function getLocale(): Promise<Locale> {
  const v = (await headers()).get(LOCALE_HEADER)
  return isLocale(v) ? v : DEFAULT_LOCALE
}

/** Absolute URL of a path in a locale. */
export function localeUrl(path: string, locale: Locale): string {
  const p = localePath(path, locale)
  return p === '/' ? SITE_URL : `${SITE_URL}${p}`
}

/** hreflang map for a path that exists in every UI language. */
export function localeLanguages(path: string): Record<string, string> {
  const languages: Record<string, string> = {}
  for (const l of LOCALES) languages[l] = localeUrl(path, l)
  languages['x-default'] = localeUrl(path, DEFAULT_LOCALE)
  return languages
}

/** canonical + hreflang alternates for a page that has a version per UI language. */
export function localeAlternates(path: string, locale: Locale): NonNullable<Metadata['alternates']> {
  return { canonical: localeUrl(path, locale), languages: localeLanguages(path) }
}

// Default share card per UI language (scripts/generate-og.mjs).
const OG_IMAGE: Record<Locale, string> = { en: 'og.png', ru: 'og-ru.png', ro: 'og-ro.png' }

/** Title/description/OpenGraph/Twitter block for a plain (non-entity) page. */
export function pageMetadata(opts: {
  path: string
  locale: Locale
  title: string
  description: string
  ogDescription?: string
  keywords?: string[]
  image?: { url: string; width?: number; height?: number; alt: string; type?: string }
}): Metadata {
  const { path, locale, title, description } = opts
  const url = localeUrl(path, locale)
  const image = opts.image ?? {
    url: `${SITE_URL}/img/${OG_IMAGE[locale]}`,
    width: 1200,
    height: 630,
    alt: 'SomeShelf',
    type: 'image/png',
  }
  return {
    title,
    description,
    ...(opts.keywords ? { keywords: opts.keywords } : {}),
    alternates: localeAlternates(path, locale),
    openGraph: {
      type: 'website',
      url,
      title,
      description: opts.ogDescription ?? description,
      siteName: 'SomeShelf',
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description: opts.ogDescription ?? description, images: [image] },
  }
}

/** Metadata of one of the plain public pages (home, discover, about, legal…) in the request's locale. */
export async function staticPageMetadata(
  page: import('./seoText').StaticPage,
  extra?: { keywords?: string[] },
): Promise<Metadata> {
  const { PAGE_TEXT, PAGE_PATH } = await import('./seoText')
  const locale = await getLocale()
  const t = PAGE_TEXT[page][locale]
  return pageMetadata({
    path: PAGE_PATH[page],
    locale,
    title: t.title,
    description: t.description,
    ogDescription: t.og,
    keywords: extra?.keywords,
  })
}

// The content language a request asks for: ?lang= wins; otherwise a /ru or /ro
// URL asks for that language (when the catalog has it — see localizedFor).
export const wantedLang = (rawLang: string | string[] | undefined, locale: Locale) =>
  parseLang(rawLang) || (locale !== 'en' ? locale : '')

// URL of a page in a content language: the UI languages have prefixed URLs
// (/ru/b/…), anything else is the same page with ?lang=xx.
export function pageUrl(path: string, lang: string, locale: Locale): string {
  if (isLocale(lang)) return localeUrl(path, lang)
  return lang ? `${localeUrl(path, 'en')}?lang=${lang}` : localeUrl(path, locale)
}

