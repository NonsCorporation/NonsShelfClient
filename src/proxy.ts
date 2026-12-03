import { NextResponse, type NextRequest } from 'next/server'
import { DEFAULT_LOCALE, LOCALE_HEADER, splitLocale } from '@/lib/i18n'

// Locale-prefixed URLs. /ru/… and /ro/… are served by the same pages as the
// unprefixed ones (an internal rewrite — the browser URL keeps the prefix) with
// the locale passed down in a request header, so the server renders and tags the
// page in that language. /en/… permanently redirects to the unprefixed URL,
// which is the one canonical address of every English page.
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl
  const { locale, path } = splitLocale(pathname)

  if (locale === DEFAULT_LOCALE) {
    const url = req.nextUrl.clone()
    url.pathname = path
    url.search = search
    return NextResponse.redirect(url, 308)
  }

  // Always overwrite the header: a client must not be able to pick a locale by sending it.
  const headers = new Headers(req.headers)
  headers.set(LOCALE_HEADER, locale ?? DEFAULT_LOCALE)

  if (locale) {
    const url = req.nextUrl.clone()
    url.pathname = path
    return NextResponse.rewrite(url, { request: { headers } })
  }
  return NextResponse.next({ request: { headers } })
}

export const config = {
  // Pages only: not the API, Next internals, sitemaps or anything with a file extension.
  matcher: ['/((?!api/|_next/|sitemaps/|.*\\..*).*)'],
}
