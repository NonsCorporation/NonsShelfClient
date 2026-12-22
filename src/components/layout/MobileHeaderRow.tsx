'use client'

import { useState } from 'react'
import ShelfLogo from '@/components/branding/ShelfLogo'
import MobileCatalogSearch from './MobileCatalogSearch'
import { useAuth } from '../../contexts/AuthContext'
import { useLoginModal } from '../../contexts/LoginModalContext'

// The mobile-only top row (logo + catalog search) that Feed originally had to
// itself. Discover/Home render it too now, since the mobile bottom nav has no
// search entry and desktop's inline HeaderSearch isn't reachable on small
// screens — signed-out visitors need a way to search on mobile as much as
// signed-in ones do.
export default function MobileHeaderRow({ t }: { t: (key: string) => string }) {
  const [searchFocused, setSearchFocused] = useState(false)
  const { isAuthenticated, loading } = useAuth()
  const { openLogin } = useLoginModal()

  return (
    <div className="mb-5 flex items-center gap-3 lg:hidden">
      {!searchFocused && (
        <div className="flex flex-shrink-0 items-center gap-2">
          <ShelfLogo className="h-6 w-6 text-[var(--text)]" />
          <span className="font-title text-xl font-semibold tracking-tight text-[var(--text)]">SomeShelf</span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <MobileCatalogSearch t={t} onFocusChange={setSearchFocused} />
      </div>
      {!searchFocused && !isAuthenticated && !loading && (
        <button
          onClick={() => openLogin()}
          className="flex-shrink-0 rounded-full bg-nonsprimary px-3.5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
        >
          {t('signUp')}
        </button>
      )}
    </div>
  )
}
