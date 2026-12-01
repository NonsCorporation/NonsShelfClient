'use client'

import { useAuth } from '@/contexts/AuthContext'
import Feed from '@/screens/Feed'
import Discover, { type InitialDiscoverData } from '@/screens/Discover'
import AppLoadingSkeleton from '@/components/ui/Skeletons'

// The home route serves two audiences. Signed-in members get their feed;
// signed-out visitors and search crawlers get Discover pre-populated on the
// server. `hasSessionHint` (from the server checking auth cookies) prevents
// signed-in visitors from flashing Discover during the brief /api/me check.
export default function Home({
  hasSessionHint = false,
  initialDiscover,
}: {
  hasSessionHint?: boolean
  initialDiscover?: InitialDiscoverData
} = {}) {
  const { isAuthenticated, loading } = useAuth()
  if (loading && hasSessionHint) return <AppLoadingSkeleton />
  return isAuthenticated ? <Feed /> : <Discover initialDiscover={initialDiscover} />
}
