'use client'

import { useEffect, type ReactNode } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useLoginModal, type LoginReason } from '@/contexts/LoginModalContext'
import { useLocation, useNavigate } from '@/lib/router'
import AppLoadingSkeleton from '@/components/ui/Skeletons'

// Routes anyone (including crawlers and signed-out visitors) may open without
// being redirected to sign in.
const PUBLIC_PATHS = new Set(['/', '/discover', '/official', '/about', '/legal', '/legal/terms', '/legal/privacy', '/legal/delete-account'])

const isPublicPath = (pathname: string) =>
  PUBLIC_PATHS.has(pathname) ||
  /^\/u\/[^/]+\/?$/.test(pathname) ||
  /^\/series\/[^/]+\/?$/.test(pathname) ||
  /^\/franchise\/[^/]+\/?$/.test(pathname) ||
  /^\/messages\/invite\/[^/]+\/?$/.test(pathname) ||
  /^\/bingo(\/|$)/.test(pathname)

function reasonFor(pathname: string): LoginReason | undefined {
  if (pathname.startsWith('/u/')) return 'profile'
  if (pathname.startsWith('/library') || pathname.startsWith('/lists') || pathname.startsWith('/shelf')) return 'library'
  if (pathname.startsWith('/notifications')) return 'notifications'
  if (pathname.startsWith('/statistics')) return 'statistics'
  if (pathname.startsWith('/challenge')) return 'challenge'
  if (pathname.startsWith('/messages')) return 'messages'
  return undefined
}

// Gates personal routes behind the session. Public routes render immediately
// (including during SSR) so search engines and signed-out visitors see real
// content instead of a loading skeleton.
export default function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, isAuthenticated } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { openLogin } = useLoginModal()

  const pub = isPublicPath(pathname)
  const blocked = !loading && !isAuthenticated && !pub

  useEffect(() => {
    if (!blocked) return
    const reason = reasonFor(pathname)
    navigate('/', { replace: true })
    openLogin(reason)
  }, [blocked, pathname, navigate, openLogin])

  if (pub) return <>{children}</>

  if (loading || blocked) {
    return <AppLoadingSkeleton />
  }

  return <>{children}</>
}
