import type { Metadata } from 'next'
import LegalTerms from '@/screens/LegalTerms'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

export const metadata: Metadata = {
  title: 'Terms and Conditions | SomeShelf',
  description: 'Terms and conditions for using SomeShelf.',
  alternates: { canonical: `${SITE_URL}/legal/terms` },
}

export default function Page() {
  return <LegalTerms />
}
