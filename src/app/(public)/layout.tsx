import PublicProviders from './PublicProviders'
import { getLocale } from '@/lib/seo'

// Public, server-rendered pages (book/film detail). No auth gate — anonymous
// visitors and crawlers see the content; signed-in users still get the
// interactive controls once the session resolves on the client.
export default async function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return <PublicProviders locale={await getLocale()}>{children}</PublicProviders>
}
