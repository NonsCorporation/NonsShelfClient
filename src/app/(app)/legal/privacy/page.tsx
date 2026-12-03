import type { Metadata } from 'next'
import { staticPageMetadata } from '@/lib/seo'
import LegalPrivacy from '@/screens/LegalPrivacy'

export const generateMetadata = (): Promise<Metadata> => staticPageMetadata('privacy')

export default function Page() {
  return <LegalPrivacy />
}
