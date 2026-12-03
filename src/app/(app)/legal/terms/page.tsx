import type { Metadata } from 'next'
import { staticPageMetadata } from '@/lib/seo'
import LegalTerms from '@/screens/LegalTerms'

export const generateMetadata = (): Promise<Metadata> => staticPageMetadata('terms')

export default function Page() {
  return <LegalTerms />
}
