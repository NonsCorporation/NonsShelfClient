import type { Metadata } from 'next'
import { staticPageMetadata } from '@/lib/seo'
import LegalDeleteAccount from '@/screens/LegalDeleteAccount'

export const generateMetadata = (): Promise<Metadata> => staticPageMetadata('deleteAccount')

export default function Page() {
  return <LegalDeleteAccount />
}
