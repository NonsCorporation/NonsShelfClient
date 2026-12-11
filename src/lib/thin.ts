import type { Metadata } from 'next'
import { isLocale } from './i18n'

// Which public pages are too thin to be worth indexing, and which URL variants
// must stay out of the index. Thin pages are served `noindex, follow` (links
// still pass) and are left out of the sitemap by the API
// (someshelf-server …/sitemap_handler) — keep the two rules in sync.

/** A person without a biography needs this many distinct works to be indexed
 *  (mirrors MinPersonWorks in the server's sitemap handler). */
export const MIN_PERSON_WORKS = 3

/** A book/film page is thin when it has neither a description nor a single rating. */
export const isThinMedia = (description: string | undefined | null, ratingCount: number): boolean =>
  !description?.trim() && ratingCount <= 0

/** A person page is thin when there's no biography and only a few known works. */
export const isThinPerson = (bio: string | undefined | null, distinctWorks: number): boolean =>
  !bio?.trim() && distinctWorks < MIN_PERSON_WORKS

/** `?lang=xx` variants for languages without their own URL prefix (ja, de, …):
 *  only the content differs while the interface stays English, which Google
 *  treats as duplicates. The UI languages (/ru, /ro) have real URLs and are indexable. */
export const isContentLangVariant = (lang: string): boolean => !!lang && !isLocale(lang)

/** The `robots` metadata for a page: noindex/follow when thin or an extra ?lang= variant. */
export function robotsFor(noindex: boolean): Pick<Metadata, 'robots'> {
  return noindex ? { robots: { index: false, follow: true } } : {}
}
