'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from '@/lib/router'
import {
  IoHomeOutline,
  IoLibraryOutline,
  IoCompassOutline,
  IoCalendarOutline,
  IoSearch,
  IoClose,
  IoChevronDown,
  IoLogOutOutline,
  IoLogInOutline,
  IoPersonOutline,
  IoNotificationsOutline,
  IoInformationCircleOutline,
  IoPencilOutline,
  IoChatbubblesOutline,
  IoPawOutline, IoShieldCheckmarkOutline } from 'react-icons/io5'
import type { IconType } from 'react-icons'
import { HiOutlineLibrary } from 'react-icons/hi'
import { useLanguage } from '../../contexts/LanguageContext'
import LanguageSelect from '@/components/ui/LanguageSelect'
import { useAuth } from '../../contexts/AuthContext'
import { useNotifications } from '../../contexts/NotificationContext'
import { useOptionalChat } from '../../contexts/ChatContext'
import { useLoginModal } from '../../contexts/LoginModalContext'
import BoringAvatar from '@/components/ui/BoringAvatar'
import { userPath, mediaPath } from '../../lib/paths'
import { isLibrarian } from '../../services/librarianService'
import { HORIZON_ON, isHorizon } from '../../lib/horizon'
import GlowingHorizon from '../badges/GlowingHorizon'
import { catalogService, type CatalogItem } from '../../services/catalogService'
import TypeBadge from '@/components/badges/TypeBadge'
import ShelfLogo from '@/components/branding/ShelfLogo'
import InfinityLoader from '@/components/ui/InfinityLoader'
import { useLogoutConfirm } from '@/components/auth/useLogoutConfirm'
import { useRotatingPlaceholder } from '@/lib/useRotatingPlaceholder'
import { searchParamsFor } from '@/lib/searchParams'
import BookCover from '@/components/media/BookCover'

type NavItem = { to: string; label: string; icon: IconType; match: (p: string) => boolean }

export default function Header() {
  const location = useLocation()
  const { language, setLanguage, t } = useLanguage()
  const { user, isAuthenticated, loading } = useAuth()
  const { ask: askLogout, modal: logoutModal } = useLogoutConfirm()
  const { totalUnread, unreadCount } = useNotifications()
  const chatUnread = useOptionalChat()?.unreadTotal ?? 0
  const { openLogin } = useLoginModal()

  const [accountOpen, setAccountOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const hidden = useHideOnScroll(accountOpen || profileOpen)

  const display = user
    ? {
        id: user.id,
        handle: user.username,
        profileId: user.username || user.uuid || '',
        name: user.name || user.username,
        avatar: user.avatar_url || '',
      }
    : null

  const path = location.pathname

  const nav: NavItem[] = useMemo(() => {
    const items: NavItem[] = [
      { to: '/', label: t('home'), icon: IoHomeOutline, match: (p) => p === '/' },
      { to: '/library', label: t('library'), icon: IoLibraryOutline, match: (p) => p === '/library' },
      { to: '/discover', label: t('discover'), icon: IoCompassOutline, match: (p) => p === '/discover' },
      { to: '/statistics', label: t('statistics'), icon: IoCalendarOutline, match: (p) => p === '/statistics' },
    ]
    if (isLibrarian(user?.role)) {
      items.push({ to: '/librarians', label: t('librarians'), icon: HiOutlineLibrary, match: (p) => p.startsWith('/librarian') })
    }
    return items
  }, [t, user?.role])

  const accountRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!accountOpen) return
    const onClick = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setAccountOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [accountOpen])

  const profileRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!profileOpen) return
    const onClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [profileOpen])

  useEffect(() => {
    setAccountOpen(false)
    setProfileOpen(false)
  }, [path])

  return (
    <>
      {/* ── Top header (desktop only) ── */}
      <header
        className={`sticky top-0 z-40 hidden bg-gradient-to-b from-[var(--bg)] via-[var(--bg)]/85 to-transparent transition-transform duration-300 will-change-transform lg:block ${
          hidden ? '-translate-y-full' : 'translate-y-0'
        }`}
      >
        <div className="relative mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 md:px-8">
          {/* Brand */}
          <Link to="/" className="group flex flex-shrink-0 items-center gap-2">
            <ShelfLogo className="h-5 w-5 text-[var(--text)]" />
            <span className="whitespace-nowrap text-[15px] font-bold tracking-tight text-[var(--text)]">
              SomeShelf
            </span>
          </Link>

          {/* Centered rounded nav pill — solid tactile surface, text-only links,
              crisp inverted active state, and inline expandable search. */}
          <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--container)] p-1 shadow-sm">
            <nav className="flex items-center gap-0.5">
              {nav.map((item) => {
                const active = item.match(path)
                const Icon = item.icon
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] transition-colors ${
                      active
                        ? 'bg-[var(--container-2)] font-semibold text-[var(--text)]'
                        : 'font-medium text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Icon className="h-[15px] w-[15px]" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </nav>

            <div className="mx-0.5 h-4 w-px flex-shrink-0 bg-[var(--border-subtle)]" />

            <Suspense fallback={<div className="h-8 w-8" />}>
              <HeaderSearch />
            </Suspense>
          </div>

          {/* Right cluster */}
          <div className="ml-auto flex items-center gap-1.5">
            {isLibrarian(user?.role) && (
              <Link
                to="/pet"
                aria-label={t('pet')}
                title={t('pet')}
                className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[var(--container)] hover:text-[var(--text)] ${path === '/pet' ? 'bg-[var(--container)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
              >
                <IoPawOutline className="h-[18px] w-[18px]" />
              </Link>
            )}
            {isAuthenticated && (
              <Link
                to="/messages"
                aria-label={t('chatTitle')}
                className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[var(--container)] hover:text-[var(--text)] ${path.startsWith('/messages') ? 'bg-[var(--container)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
              >
                <IoChatbubblesOutline className="h-[18px] w-[18px]" />
                {chatUnread > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-nonsprimary px-1 text-[10px] font-bold leading-none text-white">
                    {chatUnread > 99 ? '99+' : chatUnread}
                  </span>
                )}
              </Link>
            )}
            {isAuthenticated && (
              <Link
                to="/notifications"
                aria-label="Notifications"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[var(--container)] hover:text-[var(--text)] ${path === '/notifications' ? 'bg-[var(--container)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
              >
                <IoNotificationsOutline className="h-[18px] w-[18px]" />
                {totalUnread > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-nonsprimary px-1 text-[10px] font-bold leading-none text-white">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </Link>
            )}

            {/* Account — desktop only; mobile uses the bottom-nav profile sheet */}
            {isAuthenticated && display ? (
              <div ref={accountRef} className="relative ml-0.5">
                <button
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-label={t('viewProfile')}
                  className="flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 transition-colors hover:bg-[var(--container)]"
                >
                  <Avatar display={display} />
                  <IoChevronDown
                    className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform ${
                      accountOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {accountOpen && (
                  <div className="animate-fade-up absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--container)_94%,transparent)] shadow-2xl backdrop-blur-xl">
                    <Link
                      to={userPath(display.profileId)}
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--surface)]"
                    >
                      <Avatar display={display} big />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--text)]">{display.name}</span>
                        <span className="block truncate text-xs text-[var(--text-muted)]">@{display.handle}</span>
                      </span>
                    </Link>

                    <div className="h-px bg-[var(--border-subtle)]" />

                    <Link
                      to={`${userPath(display.profileId)}/edit`}
                      onClick={() => setAccountOpen(false)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoPencilOutline className="h-[18px] w-[18px]" />
                      {t('editProfile')}
                    </Link>
                    {user?.role === 'admin' && (
                      <Link
                        to="/admin"
                        onClick={() => setAccountOpen(false)}
                        className={`flex w-full items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/admin' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                      >
                        <IoShieldCheckmarkOutline className="h-[18px] w-[18px]" />
                        {t('adminPanel')}
                      </Link>
                    )}

                    <div className="h-px bg-[var(--border-subtle)]" />

                    <div className="p-2">
                      <p className="px-2 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                        {t('language')}
                      </p>
                      <div className="px-2 pb-2">
                        <LanguageSelect value={language} onChange={setLanguage} />
                      </div>
                    </div>

                    <div className="h-px bg-[var(--border-subtle)]" />

                    {HORIZON_ON && (
                      <>
                        <Link
                          to="/horizon"
                          onClick={() => setAccountOpen(false)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                        >
                          <GlowingHorizon />
                          {isHorizon(user?.horizon) ? t('horizonYou') : t('horizonJoin')}
                        </Link>

                        <div className="h-px bg-[var(--border-subtle)]" />
                      </>
                    )}

                    <Link
                      to="/about"
                      onClick={() => setAccountOpen(false)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoInformationCircleOutline className="h-[18px] w-[18px]" />
                      {t('about') || 'About'}
                    </Link>

                    <div className="h-px bg-[var(--border-subtle)]" />

                    <button
                      onClick={() => { setAccountOpen(false); askLogout() }}
                      className="flex w-full items-center gap-3 px-4 py-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoLogOutOutline className="h-[18px] w-[18px]" />
                      {t('logout') || 'Log out'}
                    </button>
                  </div>
                )}
              </div>
            ) : !loading ? (
              <button
                onClick={() => openLogin()}
                className="ml-0.5 flex items-center gap-1.5 rounded-full bg-nonsprimary px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-nonsprimaryfocus"
              >
                <IoLogInOutline className="h-[17px] w-[17px]" />
                <span>{t('login') || 'Sign in'}</span>
              </button>
            ) : null}
          </div>
        </div>

      </header>

      {/* ── Bottom gradient scrim ── */}
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-40 h-20 bg-gradient-to-t from-[var(--bg)] to-transparent lg:hidden" />

      {/* ── Mobile bottom nav (floating oval pill) ── */}
      <div className="pointer-events-none fixed bottom-6 left-0 right-0 z-50 flex justify-center lg:hidden">
        <nav className="pointer-events-auto relative flex items-center gap-0.5 rounded-full border border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--nav-bg)_85%,transparent)] px-2.5 py-2.5 shadow-2xl backdrop-blur-xl">
          {[
            { to: '/', icon: IoHomeOutline, label: t('home') || 'Home', active: path === '/' },
            { to: '/discover', icon: IoCompassOutline, label: t('discover') || 'Discover', active: path === '/discover' },
            { to: '/library', icon: IoLibraryOutline, label: t('library') || 'Library', active: path === '/library' },
            { to: '/statistics', icon: IoCalendarOutline, label: t('statistics') || 'Statistics', active: path === '/statistics' },
          ].map(({ to, icon: Icon, label, active }, i) => (
            <Link
              key={to}
              to={to}
              className={`relative flex flex-col items-center gap-1 px-3 py-2 ${
                i === 0 ? 'rounded-l-[27px] rounded-r-2xl' : 'rounded-2xl'
              }`}
            >
              <span
                className={`absolute inset-0 origin-center bg-[var(--surface)] ring-1 ring-inset ring-[var(--border-subtle)] transition-all duration-200 ease-out ${
                  i === 0 ? 'rounded-l-[27px] rounded-r-2xl' : 'rounded-2xl'
                } ${
                  active ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
                }`}
              />
              <span className="relative flex h-6 items-center justify-center">
                <Icon className={`h-6 w-6 transition-colors duration-200 ${active ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`} />
              </span>
              <span className={`relative text-[10px] font-medium leading-none transition-colors duration-200 ${active ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>
                {label}
              </span>
            </Link>
          ))}

          {/* Profile — opens compact popover */}
          <div ref={profileRef} className="relative">
            <button
              onClick={() => setProfileOpen((v) => !v)}
              className="relative flex flex-col items-center gap-1 rounded-2xl px-3 py-2"
            >
              <span
                className={`absolute inset-0 origin-center rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--border-subtle)] transition-all duration-200 ease-out ${
                  profileOpen ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
                }`}
              />
              <span className="relative flex h-6 items-center justify-center">
                {display ? <Avatar display={display} /> : <IoPersonOutline className={`h-6 w-6 transition-colors duration-200 ${profileOpen ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`} />}
                {isAuthenticated && (totalUnread > 0 || chatUnread > 0) && (
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-nonsprimary ring-2 ring-[var(--nav-bg)]" />
                )}
              </span>
              <span className={`relative text-[10px] font-medium leading-none transition-colors duration-200 ${profileOpen ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{t('profile') || 'Profile'}</span>
            </button>

            {/* Compact popover */}
            {profileOpen && (
              <div className="animate-fade-up absolute bottom-full right-0 mb-3 w-56 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--container)_96%,transparent)] shadow-2xl backdrop-blur-xl">
                {isAuthenticated && display ? (
                  <Link
                    to={userPath(display.profileId)}
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--surface)]"
                  >
                    <Avatar display={display} big />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-[var(--text)]">{display.name}</span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">@{display.handle}</span>
                    </span>
                  </Link>
                ) : (
                  <button
                    onClick={() => { openLogin(); setProfileOpen(false) }}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--surface)]"
                  >
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[var(--surface)] ring-1 ring-inset ring-[var(--border-subtle)]">
                      <IoPersonOutline className="h-[18px] w-[18px] text-[var(--text-muted)]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[var(--text)]">{t('login') || 'Sign in'}</span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">{t('loginSubtitle') || 'Sign in to your account.'}</span>
                    </span>
                  </button>
                )}

                {isAuthenticated && (
                  <>
                    <div className="h-px bg-[var(--border-subtle)]" />
                    {display && (
                      <Link
                        to={`${userPath(display.profileId)}/edit`}
                        onClick={() => setProfileOpen(false)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                      >
                        <IoPencilOutline className="h-[18px] w-[18px]" />
                        {t('editProfile')}
                      </Link>
                    )}
                    {user?.role === 'admin' && (
                      <Link
                        to="/admin"
                        onClick={() => setProfileOpen(false)}
                        className={`flex w-full items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/admin' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                      >
                        <IoShieldCheckmarkOutline className="h-[18px] w-[18px]" />
                        {t('adminPanel')}
                      </Link>
                    )}
                    {isLibrarian(user?.role) && (
                      <Link
                        to="/pet"
                        onClick={() => setProfileOpen(false)}
                        className={`flex w-full items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/pet' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                      >
                        <IoPawOutline className="h-[18px] w-[18px]" />
                        {t('pet')}
                      </Link>
                    )}
                    <Link
                      to="/messages"
                      onClick={() => setProfileOpen(false)}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path.startsWith('/messages') ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                    >
                      <span className="relative flex items-center justify-center">
                        <IoChatbubblesOutline className="h-[18px] w-[18px]" />
                        {chatUnread > 0 && (
                          <span className="absolute right-0 top-0 flex h-3.5 min-w-[14px] -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-full bg-nonsprimary px-1 text-[9px] font-bold leading-none text-white">
                            {chatUnread > 99 ? '99+' : chatUnread}
                          </span>
                        )}
                      </span>
                      {t('chatTitle')}
                    </Link>
                    <Link
                      to="/notifications"
                      onClick={() => setProfileOpen(false)}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/notifications' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                    >
                      <span className="relative flex items-center justify-center">
                        <IoNotificationsOutline className="h-[18px] w-[18px]" />
                        {totalUnread > 0 && (
                          <span className="absolute right-0 top-0 flex h-3.5 min-w-[14px] -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-full bg-nonsprimary px-1 text-[9px] font-bold leading-none text-white">
                            {totalUnread > 99 ? '99+' : totalUnread}
                          </span>
                        )}
                      </span>
                      {t('notifications') || 'Notifications'}
                    </Link>
                  </>
                )}

                <div className="h-px bg-[var(--border-subtle)]" />

                <div className="p-3">
                  <LanguageSelect value={language} onChange={setLanguage} />
                </div>

                {/* renders librarian link for authorized accounts */}
                {isLibrarian(user?.role) && (
                  <>
                    <div className="h-px bg-[var(--border-subtle)]" />
                    <Link
                      to="/librarians"
                      onClick={() => setProfileOpen(false)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <HiOutlineLibrary className="h-[18px] w-[18px]" />
                      {t('librarians') || 'Librarians'}
                    </Link>
                  </>
                )}

                <div className="h-px bg-[var(--border-subtle)]" />

                {HORIZON_ON && (
                  <>
                    <Link
                      to="/horizon"
                      onClick={() => setProfileOpen(false)}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/horizon' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                    >
                      <GlowingHorizon />
                      {isHorizon(user?.horizon) ? t('horizonYou') : t('horizonJoin')}
                    </Link>

                    <div className="h-px bg-[var(--border-subtle)]" />
                  </>
                )}

                <Link
                  to="/about"
                  onClick={() => setProfileOpen(false)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/about' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                >
                  <IoInformationCircleOutline className="h-[18px] w-[18px]" />
                  {t('about') || 'About'}
                </Link>

                {isAuthenticated && (
                  <>
                    <div className="h-px bg-[var(--border-subtle)]" />
                    <button
                      onClick={() => { setProfileOpen(false); askLogout() }}
                      className="flex w-full items-center gap-3 px-4 py-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoLogOutOutline className="h-[18px] w-[18px]" />
                      {t('logout') || 'Log out'}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </nav>
      </div>

      {logoutModal}
    </>
  )

  function Avatar({ display, big, small }: { display: { id: number; handle: string; name: string; avatar: string }; big?: boolean; small?: boolean }) {
    const px = big ? 36 : small ? 20 : 32
    return display.avatar ? (
      <img src={display.avatar} alt={display.name} style={{ width: px, height: px }} className="flex-shrink-0 rounded-full object-cover" />
    ) : (
      <span className="flex-shrink-0 overflow-hidden rounded-full" style={{ width: px, height: px }}>
        <BoringAvatar size={px} name={`user-${display.id}`} />
      </span>
    )
  }
}

function useHideOnScroll(locked: boolean): boolean {
  const [hidden, setHidden] = useState(false)
  const lastY = useRef(0)

  useEffect(() => {
    const scrollTop = () =>
      window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0
    lastY.current = scrollTop()
    const onScroll = () => {
      const y = scrollTop()
      const delta = y - lastY.current
      if (Math.abs(delta) > 6) {
        setHidden(delta > 0 && y > 80)
        lastY.current = y
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    return () => window.removeEventListener('scroll', onScroll, { capture: true })
  }, [])

  return locked ? false : hidden
}

function HeaderSkeletons() {
  return (
    <>
      <style>{`
        @keyframes hsk {
          0%   { background-position: -300px 0 }
          100% { background-position:  300px 0 }
        }
        .hsk {
          border-radius: 5px;
          background: linear-gradient(
            90deg,
            var(--surface-hover) 25%,
            var(--surface-active) 50%,
            var(--surface-hover) 75%
          );
          background-size: 600px 100%;
          animation: hsk 1.5s ease-in-out infinite;
        }
      `}</style>
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 rounded-xl p-2"
          style={{ opacity: 1 - i * 0.18 }}
        >
          <div className="hsk h-12 w-8 flex-shrink-0 rounded" />
          <div className="flex flex-1 flex-col gap-1.5">
            <div className="hsk h-3.5 w-2/3 rounded" />
            <div className="hsk h-3 w-2/5 rounded" />
          </div>
        </div>
      ))}
    </>
  )
}

function HeaderSearch() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const isSearchPage = pathname === '/search'
  const [value, setValue] = useState(params.get('q') ?? '')
  const searchPlaceholder = useRotatingPlaceholder(t('searchFor'), t('searchForWords'), !value)
  const [expanded, setExpanded] = useState(isSearchPage)
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<CatalogItem[]>([])
  const [loading, setLoading] = useState(false)
  const [importing, setImporting] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const qParam = params.get('q') ?? ''
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(qParam)
  }, [qParam])

  useEffect(() => {
    if (isSearchPage) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setExpanded(true)
    }
  }, [isSearchPage])

  useEffect(() => {
    if (!value || !open) {
      setResults([])
      setImporting(false)
      return
    }
    setLoading(true)
    const timer = setTimeout(async () => {
      const data = await catalogService.getCatalog(value).catch(() => [] as CatalogItem[])
      if (data.length > 0) {
        setResults(data.slice(0, 5))
        setLoading(false)
        return
      }
      setImporting(true)
      const fill = await catalogService.searchFill(value, { limit: 10, series : true })
      setImporting(false)
      setResults(fill.items.slice(0, 5))
      setLoading(false)
    }, 300)
    return () => clearTimeout(timer)
  }, [value, open])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        if (!value && !isSearchPage) setExpanded(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [value, isSearchPage])

  const expand = () => {
    setExpanded(true)
    setOpen(true)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const submit = () => {
    setOpen(false)
    // Already on /search: keep the chosen tab and sort for the new query.
    const search = searchParamsFor(value, isSearchPage ? params : null).toString()
    navigate({ pathname: '/search', search: search ? `?${search}` : '' })
  }

  return (
    <div ref={containerRef} className="relative flex items-center">
      {!expanded && (
        <button
          onClick={expand}
          aria-label={t('globalSearch')}
          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
        >
          <IoSearch className="h-[16px] w-[16px]" />
        </button>
      )}

      {expanded && (
        <div className="relative flex items-center">
          <IoSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            value={value}
            onFocus={() => setOpen(true)}
            onChange={(e) => { setValue(e.target.value); setOpen(true) }}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder={searchPlaceholder}
            aria-label={t('globalSearch')}
            className="h-8 w-56 rounded-full bg-[var(--surface)] pl-9 pr-7 text-[13px] text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none md:w-64"
          />
          {value && (
            <button
              type="button"
              onClick={() => { setValue(''); setResults([]); inputRef.current?.focus() }}
              aria-label={t('clear') || 'Clear'}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <IoClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {open && value && (
        <div className="animate-fade-up absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--container)_94%,transparent)] shadow-2xl backdrop-blur-xl">
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {loading && !importing && <HeaderSkeletons />}

            {importing && (
              <div className="flex justify-center py-3">
                <InfinityLoader size={80} hint={t('searchingExternal')} />
              </div>
            )}

            {!loading && !importing && results.length > 0 ? (
              results.map((item) => (
                <Link
                  key={item.id}
                  to={mediaPath(item)}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-[var(--surface)]"
                >
                  <div className="relative aspect-[2/3] w-8 flex-shrink-0">
                    <BookCover url={item.coverUrl} title={item.title} author={item.author} className="h-full w-full rounded object-cover" />
                    <TypeBadge type={item.type} position="-top-1 -right-1" size="h-5 w-5" iconSize="h-2.5 w-2.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[var(--text)]">{item.title}</div>
                    <div className="truncate text-xs text-[var(--text-muted)]">
                      {item.type === 'book' ? item.author : item.director || item.author}
                    </div>
                  </div>
                </Link>
              ))
            ) : null}

            {!loading && !importing && results.length === 0 && (
              <div className="p-4 text-center text-sm text-[var(--text-muted)]">{t('noResults')}</div>
            )}
          </div>
          <div className="border-t border-[var(--border-subtle)] p-2">
            <button
              onClick={submit}
              className="w-full rounded-xl bg-[var(--surface)] py-2 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              {t('seeAllResults')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}