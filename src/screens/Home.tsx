'use client'

import { useAuth } from '@/contexts/AuthContext'
import Feed from '@/screens/Feed'
import Discover, { type InitialDiscoverData } from '@/screens/Discover'

// The home route serves two audiences. Signed-in members get their feed;
// signed-out visitors and search crawlers get Discover pre-populated on the
// server. When `hasSessionHint` is true we mount <Feed /> right away while
// /api/me resolves — <Feed /> keeps its ghost post skeletons up until both
// auth and feed data land, avoiding a double-flash between a separate auth
// skeleton and the real Feed layout.
export default function Home({
  hasSessionHint = false,
  initialDiscover,
}: {
  hasSessionHint?: boolean
  initialDiscover?: InitialDiscoverData
} = {}) {
  const { isAuthenticated, loading } = useAuth()
  if (loading && hasSessionHint) return <Feed />
  return isAuthenticated ? <Feed /> : <Discover initialDiscover={initialDiscover} />
}
