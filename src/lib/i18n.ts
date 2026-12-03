// URL locale plumbing, shared by server and client code.
//
// English is the default and lives at the unprefixed URL (someshelf.com/b/…),
// Russian and Romanian at /ru/… and /ro/…. `/en/…` is accepted too and 308s to
// the unprefixed URL (src/proxy.ts), so every English page keeps exactly one
// canonical address and the URLs that are already indexed don't change.

export const LOCALES = ['en', 'ru', 'ro'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'

/** Request header the proxy sets so server components know the URL locale. */
export const LOCALE_HEADER = 'x-locale'

export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v)

/** Splits "/ru/b/x" into { locale: 'ru', path: '/b/x' }; unprefixed paths give locale null. */
export function splitLocale(pathname: string): { locale: Locale | null; path: string } {
  const m = pathname.match(/^\/(en|ru|ro)(?=\/|$)(.*)$/)
  if (!m) return { locale: null, path: pathname || '/' }
  return { locale: m[1] as Locale, path: m[2] || '/' }
}

/** Prefixes an app path ("/b/x", "/b/x?y=1", "/") with a locale; English stays unprefixed. */
export function localePath(path: string, locale: Locale | null | undefined): string {
  if (!locale || locale === DEFAULT_LOCALE) return path
  if (!path.startsWith('/') || path.startsWith('//')) return path
  if (splitLocale(path.split(/[?#]/)[0]).locale) return path
  const i = path.search(/[?#]/)
  const pathname = i === -1 ? path : path.slice(0, i)
  const rest = i === -1 ? '' : path.slice(i)
  return `/${locale}${pathname === '/' ? '' : pathname}${rest}`
}

// og:locale wants language_TERRITORY.
export const OG_LOCALE: Record<Locale, string> = { en: 'en_US', ru: 'ru_RU', ro: 'ro_RO' }
