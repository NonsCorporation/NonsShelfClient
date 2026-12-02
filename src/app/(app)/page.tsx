import { Suspense } from 'react'
import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Home from '@/screens/Home'
import { getPublicDiscoverSnapshot } from '@/lib/serverApi'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')
const OG_IMAGE = `${SITE_URL}/img/og.png`

export const metadata: Metadata = {
  title: 'SomeShelf — Track Books, Movies & Series with Friends',
  description:
    'SomeShelf is an ad-free place to track the books, films, and TV series you read and watch, rate and review them, and see what your friends are into.',
  keywords: [
    'SomeShelf',
    'Someshelf',
    'book and film tracker',
    'book and movie tracker',
    'shelf for books and movies',
    'Goodreads and Letterboxd alternative',
    'track what you read and watch',
    'movie and book ratings with friends',
    'book reviews',
    'shared media catalog',
  ],
  openGraph: {
    type: 'website',
    url: SITE_URL,
    title: 'SomeShelf — Track Books, Movies & Series with Friends',
    description:
      'Track what you read and watch, rate and review books, films and series, and see what your friends are into — without ads.',
    siteName: 'SomeShelf',
    locale: 'en_US',
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'SomeShelf — Your books and films, all in one shelf.',
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SomeShelf — Track Books, Movies & Series with Friends',
    description:
      'Track what you read and watch, rate and review books, films and series, and see what your friends are into — without ads.',
    images: [{ url: OG_IMAGE, alt: 'SomeShelf — Your books and films, all in one shelf.' }],
  },
  alternates: {
    canonical: SITE_URL,
  },
}

export default async function Page() {
  const cookieStore = await cookies()
  const hasSessionHint =
    cookieStore.has('access_token') ||
    cookieStore.has('refresh_token') ||
    cookieStore.has('someshelf_logged_in')
  const initialDiscover = hasSessionHint ? undefined : await getPublicDiscoverSnapshot()

  return (
    <Suspense>
      <Home hasSessionHint={hasSessionHint} initialDiscover={initialDiscover} />
    </Suspense>
  )
}
