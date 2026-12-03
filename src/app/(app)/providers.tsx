'use client'

import type { ReactNode } from 'react'
import { AuthProvider } from '@/contexts/AuthContext'
import { LanguageProvider, type Language } from '@/contexts/LanguageContext'
import { PreferencesProvider } from '@/contexts/PreferencesContext'
import { NotificationProvider } from '@/contexts/NotificationContext'
import { ChatProvider } from '@/contexts/ChatContext'
import { CollectionProvider } from '@/contexts/CollectionContext'
import { ListProvider } from '@/contexts/ListContext'
import { LoginModalProvider } from '@/contexts/LoginModalContext'
import RequireAuth from '@/components/auth/RequireAuth'
import OnboardingGate from '@/components/auth/OnboardingGate'
import Header from '@/components/layout/Header'
import EpisodeUrlModal from '@/components/media/EpisodeUrlModal'

// SSR-safe provider tree for the (app) route group. All contexts initialize
// deterministically on the server and sync localStorage/session after mount,
// so public pages (/, /discover, /about, /series, /franchise, /legal, /u)
// render full crawlable HTML on the server instead of an empty body.
export default function Providers({ children, locale }: { children: ReactNode; locale: Language }) {
  return (
    <AuthProvider>
      <CollectionProvider>
        <ListProvider>
          <LanguageProvider initialLanguage={locale}>
            <PreferencesProvider>
              <NotificationProvider>
                <ChatProvider>
                  <LoginModalProvider>
                    <Header />
                    <EpisodeUrlModal />
                    <RequireAuth>
                      <OnboardingGate />
                      {children}
                    </RequireAuth>
                  </LoginModalProvider>
                </ChatProvider>
              </NotificationProvider>
            </PreferencesProvider>
          </LanguageProvider>
        </ListProvider>
      </CollectionProvider>
    </AuthProvider>
  )
}
