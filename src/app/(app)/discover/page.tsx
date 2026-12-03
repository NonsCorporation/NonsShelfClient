import { Suspense } from 'react'
import type { Metadata } from 'next'
import Discover from '@/screens/Discover'
import { getPublicDiscoverSnapshot } from '@/lib/serverApi'
import { staticPageMetadata } from '@/lib/seo'

export const generateMetadata = (): Promise<Metadata> => staticPageMetadata('discover')

export default async function Page() {
  const initialDiscover = await getPublicDiscoverSnapshot()
  return (
    <Suspense>
      <Discover initialDiscover={initialDiscover} />
    </Suspense>
  )
}
