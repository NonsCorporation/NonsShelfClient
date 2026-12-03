import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPublicList } from './serverApi'
import ListDetailScreen from '@/screens/ListDetail'
import type { CuratedListDetail } from '@/types'
import { getLocale, localeAlternates, localeUrl } from './seo'
import { LOCALES, OG_LOCALE, type Locale } from './i18n'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

const BY: Record<Locale, string> = { en: 'by', ru: 'от', ro: 'de' }
const FALLBACK: Record<Locale, (n: number) => string> = {
  en: (n) => `A curated list of ${n} title${n !== 1 ? 's' : ''} on SomeShelf.`,
  ru: (n) => `Подборка из ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'произведения' : 'произведений'} на SomeShelf.`,
  ro: (n) => `O listă curatoriată de ${n} ${n === 1 ? 'titlu' : 'titluri'} pe SomeShelf.`,
}

export async function buildListMetadata(id: string): Promise<Metadata> {
  const locale = await getLocale()
  const l = await getPublicList(id)
  if (!l) return { title: 'Not found | SomeShelf', robots: { index: false, follow: false } }

  const title = l.owner_username ? `${l.title} ${BY[locale]} @${l.owner_username} | SomeShelf` : `${l.title} | SomeShelf`
  const description = (
    l.description || FALLBACK[locale](l.count)
  ).slice(0, 165)
  const path = `/list/${l.uuid}`
  const url = localeUrl(path, locale)

  const firstCover = l.items.find((it) => it.media?.cover_url)?.media?.cover_url
  const rawCover = firstCover ? firstCover.replace(/^http:\/\//i, 'https://') : null
  const ogImage = { url: rawCover ?? `${SITE_URL}/icons/icon-512.png`, alt: l.title }

  return {
    title,
    description,
    alternates: localeAlternates(path, locale),
    openGraph: {
      title,
      description,
      url,
      siteName: 'SomeShelf',
      images: [ogImage],
      type: 'website',
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((x) => x !== locale).map((x) => OG_LOCALE[x]),
    },
    twitter: { card: 'summary_large_image', title, description, images: [ogImage] },
  }
}

function listJsonLd(l: CuratedListDetail): string {
  const url = `${SITE_URL}/list/${l.uuid}`
  const data = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: l.title,
    url,
    ...(l.description ? { description: l.description } : {}),
    numberOfItems: l.count,
    itemListElement: l.items.slice(0, 20).map((it, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      item: {
        '@type': it.media?.type === 'book' ? 'Book' : it.media?.type === 'series' ? 'TVSeries' : 'Movie',
        name: it.media?.title ?? '',
        url: `${SITE_URL}/${it.media?.type === 'book' ? 'b' : 'm'}/${it.media?.uuid || it.media_id}`,
      },
    })),
  }
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export default async function ListRoute({ id }: { id?: string }) {
  const list = id ? await getPublicList(id) : null
  if (id && !list) notFound()
  return (
    <>
      {list && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: listJsonLd(list) }}
        />
      )}
      <ListDetailScreen />
    </>
  )
}
