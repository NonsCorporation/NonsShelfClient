import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import FranchiseScreen from '@/screens/FranchisePage'
import { getPublicFranchise } from '@/lib/serverApi'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

type Props = { params: Promise<{ uuid: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { uuid } = await params
  const data = await getPublicFranchise(uuid)
  if (!data) return { title: 'Universe not found | SomeShelf', robots: { index: false, follow: false } }

  const title = `${data.franchise.name} — Universe & Works | SomeShelf`
  const description = (
    data.franchise.description ||
    `Explore all ${data.members.length} works in the ${data.franchise.name} universe on SomeShelf.`
  ).slice(0, 165)
  const url = `${SITE_URL}/franchise/${data.franchise.uuid}`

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
  const data = await getPublicFranchise(uuid)
  if (!data) notFound()

  const url = `${SITE_URL}/franchise/${data.franchise.uuid}`
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: data.franchise.name,
    url,
    ...(data.franchise.description ? { description: data.franchise.description } : {}),
    numberOfItems: data.members.length,
    itemListElement: data.members.slice(0, 30).map((entry, i) => ({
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
      <FranchiseScreen initialData={data} />
    </>
  )
}
