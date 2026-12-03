'use client'

import type { ReactNode } from 'react'
import { AuthProvider } from '@/contexts/AuthContext'
import { LanguageProvider, type Language } from '@/contexts/LanguageContext'
import { PreferencesProvider } from '@/contexts/PreferencesContext'
import { CollectionProvider } from '@/contexts/CollectionContext'
import { ListProvider } from '@/contexts/ListContext'
import { LoginModalProvider } from '@/contexts/LoginModalContext'
import { NotificationProvider } from '@/contexts/NotificationContext'
import { ChatProvider } from '@/contexts/ChatContext'
import Header from '@/components/layout/Header'
import EpisodeUrlModal from '@/components/media/EpisodeUrlModal'

// Providers for the public /b and /m pages. Same context tree as the app, but
// WITHOUT the mount gate and RequireAuth: these pages render their public
// catalog content on the server (for SEO) and stay readable when logged out.
// LoginModalProvider is here too — the sign-in prompts on these pages open the
// same modal as the rest of the app (the modal itself renders nothing on the
// server, so it doesn't disturb the SSR'd HTML).
// The contexts are SSR-safe (they guard localStorage), and AuthProvider simply
// resolves to "anonymous" on the server / before the session check completes.
// Header is rendered here too (mirrors app/(app)/providers.tsx) so the nav
// persists when navigating into a public book/film page instead of vanishing.
export default function PublicProviders({ children, locale }: { children: ReactNode; locale: Language }) {
  return (
    <AuthProvider>
      <LanguageProvider initialLanguage={locale}>
        <PreferencesProvider>
          <CollectionProvider>
            <ListProvider>
              <LoginModalProvider>
                <NotificationProvider>
                  <ChatProvider>
                    <Header />
                    <EpisodeUrlModal />
                    {children}
                  </ChatProvider>
                </NotificationProvider>
              </LoginModalProvider>
            </ListProvider>
          </CollectionProvider>
        </PreferencesProvider>
      </LanguageProvider>
    </AuthProvider>
  )
}
