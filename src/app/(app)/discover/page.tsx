import { Suspense } from 'react'
import type { Metadata } from 'next'
import Discover from '@/screens/Discover'
import { getPublicDiscoverSnapshot } from '@/lib/serverApi'

export const revalidate = 3600

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

export const metadata: Metadata = {
  title: 'Discover Books, Movies, Series & Authors | SomeShelf',
  description:
    'Explore trending books, films, TV series, notable authors, directors, curated lists, and reading challenges on SomeShelf.',
  alternates: {
    canonical: `${SITE_URL}/discover`,
  },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/discover`,
    title: 'Discover Books, Movies, Series & Authors | SomeShelf',
    description:
      'Explore trending books, films, TV series, notable authors, directors, and curated lists on SomeShelf.',
    siteName: 'SomeShelf',
    images: [
      {
        url: `${SITE_URL}/img/og.png`,
        width: 1200,
        height: 630,
        alt: 'Discover on SomeShelf',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Discover Books, Movies, Series & Authors | SomeShelf',
    description:
      'Explore trending books, films, TV series, notable authors, directors, and curated lists on SomeShelf.',
    images: [`${SITE_URL}/img/og.png`],
  },
}

export default async function Page() {
  const initialDiscover = await getPublicDiscoverSnapshot()
  return (
    <Suspense>
      <Discover initialDiscover={initialDiscover} />
    </Suspense>
  )
}
