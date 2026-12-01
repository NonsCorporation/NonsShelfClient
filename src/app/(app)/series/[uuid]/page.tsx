import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import SeriesScreen from '@/screens/SeriesPage'
import { getPublicSeries } from '@/lib/serverApi'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

type Props = { params: Promise<{ uuid: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { uuid } = await params
  const data = await getPublicSeries(uuid)
  if (!data) return { title: 'Series not found | SomeShelf', robots: { index: false, follow: false } }

  const title = `${data.series.name} — Series Order & Entries | SomeShelf`
  const description = (
    data.series.description ||
    `Explore all ${data.items.length} entries in the ${data.series.name} series in reading and viewing order on SomeShelf.`
  ).slice(0, 165)
  const url = `${SITE_URL}/series/${data.series.uuid}`

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: 'SomeShelf', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function Page({ params }: Props) {
  const { uuid } = await params
  const data = await getPublicSeries(uuid)
  if (!data) notFound()

  const url = `${SITE_URL}/series/${data.series.uuid}`
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: data.series.name,
    url,
    ...(data.series.description ? { description: data.series.description } : {}),
    numberOfItems: data.items.length,
    itemListElement: data.items.slice(0, 30).map((entry, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': entry.media.type === 'book' ? 'Book' : entry.media.type === 'series' ? 'TVSeries' : 'Movie',
        name: entry.media.title,
        url: `${SITE_URL}/${entry.media.type === 'book' ? 'b' : 'm'}/${entry.media.uuid || entry.media.id}`,
      },
    })),
  }).replace(/</g, '\\u003c')

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <SeriesScreen initialData={data} />
    </>
  )
}
