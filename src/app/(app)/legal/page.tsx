import type { Metadata } from 'next'
import { staticPageMetadata } from '@/lib/seo'
import Legal from '@/screens/Legal'

export const generateMetadata = (): Promise<Metadata> => staticPageMetadata('legal')

export default function Page() {
  return <Legal />
}
