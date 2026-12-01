import type { Metadata } from 'next'
import LegalPrivacy from '@/screens/LegalPrivacy'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

export const metadata: Metadata = {
  title: 'Privacy Policy | SomeShelf',
  description: 'How SomeShelf handles your account, library, and privacy — no ads, no third-party tracking.',
  alternates: { canonical: `${SITE_URL}/legal/privacy` },
}

export default function Page() {
  return <LegalPrivacy />
}
