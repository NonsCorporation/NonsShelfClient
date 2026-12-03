import { Suspense } from 'react'
import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Home from '@/screens/Home'
import { getPublicDiscoverSnapshot } from '@/lib/serverApi'
import { staticPageMetadata } from '@/lib/seo'

export const generateMetadata = (): Promise<Metadata> =>
  staticPageMetadata('home', {
    keywords: [
    'SomeShelf',
    'Someshelf',
    'book and film tracker',
    'book and movie tracker',
    'shelf for books and movies',
    'Goodreads and Letterboxd alternative',
    'track what you read and watch',
    'movie and book ratings with friends',
    'book reviews',
    'shared media catalog',
  ],
  })

export default async function Page() {
  const cookieStore = await cookies()
  const hasSessionHint =
    cookieStore.has('access_token') ||
    cookieStore.has('refresh_token') ||
    cookieStore.has('someshelf_logged_in')
  const initialDiscover = hasSessionHint ? undefined : await getPublicDiscoverSnapshot()

  return (
    <Suspense>
      <Home hasSessionHint={hasSessionHint} initialDiscover={initialDiscover} />
    </Suspense>
  )
}
