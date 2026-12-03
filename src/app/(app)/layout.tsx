import Providers from './providers'
import { getLocale } from '@/lib/seo'

// Everything under (app) is the signed-in application: client-only and gated by
// the shared-SSO RequireAuth check (Providers). The (app) route group adds no
// path segment, so these routes still live at /, /library, /discover, etc.
export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return <Providers locale={await getLocale()}>{children}</Providers>
}
