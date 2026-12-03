import type { Metadata } from 'next'
import About from '@/screens/About'
import { LOCALE_DICT } from '@/lib/locales'
import { getLocale, staticPageMetadata } from '@/lib/seo'

export const generateMetadata = (): Promise<Metadata> => staticPageMetadata('about')

const faqJsonLd = (dict: Record<string, string>) => JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
    '@type': 'Question',
    name: dict[`aboutFaqQ${n}`],
    acceptedAnswer: {
      '@type': 'Answer',
      text: dict[`aboutFaqA${n}`],
    },
  })),
}).replace(/</g, '\\u003c')

export default async function Page() {
  const FAQ_JSON_LD = faqJsonLd(LOCALE_DICT[await getLocale()])
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: FAQ_JSON_LD }} />
      <About />
    </>
  )
}
