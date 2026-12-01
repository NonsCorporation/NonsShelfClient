import type { Metadata } from 'next'
import Legal from '@/screens/Legal'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

export const metadata: Metadata = {
  title: 'Legal | SomeShelf',
  description: 'Legal information, terms of service, and privacy policy for SomeShelf.',
  alternates: { canonical: `${SITE_URL}/legal` },
}

export default function Page() {
  return <Legal />
}
