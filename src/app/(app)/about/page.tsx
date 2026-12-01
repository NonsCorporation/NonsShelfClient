import type { Metadata } from 'next'
import About from '@/screens/About'
import { en } from '@/lib/locales/en'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

export const metadata: Metadata = {
  title: 'About SomeShelf — Ad-Free Book, Film & Series Tracker',
  description:
    'Learn about SomeShelf — a small, ad-free place to track the books, films, and TV series you read and watch, rate and review them, and share with friends.',
  alternates: {
    canonical: `${SITE_URL}/about`,
  },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/about`,
    title: 'About SomeShelf — Ad-Free Book, Film & Series Tracker',
    description:
      'SomeShelf is an ad-free social library for tracking books, films, and TV series with friends.',
    siteName: 'SomeShelf',
    images: [{ url: `${SITE_URL}/img/og.png`, width: 1200, height: 630, alt: 'About SomeShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'About SomeShelf — Ad-Free Book, Film & Series Tracker',
    description:
      'SomeShelf is an ad-free social library for tracking books, films, and TV series with friends.',
    images: [`${SITE_URL}/img/og.png`],
  },
}

const FAQ_JSON_LD = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
    '@type': 'Question',
    name: en[`aboutFaqQ${n}` as keyof typeof en],
    acceptedAnswer: {
      '@type': 'Answer',
      text: en[`aboutFaqA${n}` as keyof typeof en],
    },
  })),
}).replace(/</g, '\\u003c')

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: FAQ_JSON_LD }} />
      <About />
    </>
  )
}
