'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from '@/lib/router'
import {
  IoBookOutline,
  IoChatbubbleOutline,
  IoChevronDown,
  IoClose,
  IoCompassOutline,
  IoHomeOutline,
  IoInformationCircleOutline,
  IoLibraryOutline,
  IoLogInOutline,
  IoLogOutOutline,
  IoNotificationsOutline,
  IoPencilOutline,
  IoPeopleOutline,
  IoPersonOutline,
  IoSearchOutline,
  IoShieldCheckmarkOutline,
  IoStatsChartOutline,
  IoTrophyOutline,
} from 'react-icons/io5'
import type { IconType } from 'react-icons'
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
import { searchParamsFor } from '@/lib/searchParams'
import BookCover from '@/components/media/BookCover'
import HeaderSnow from '@/components/layout/HeaderSnow'

type NavItem = { to: string; label: string; icon: IconType; match: (path: string, tab: string | null) => boolean }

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

  const nav: NavItem[] = [
    { to: '/', label: t('home'), icon: IoHomeOutline, match: (p) => p === '/' },
    { to: '/library', label: t('library'), icon: IoLibraryOutline, match: (p) => p === '/library' },
    { to: '/discover', label: t('discover'), icon: IoCompassOutline, match: (p, tab) => p === '/discover' && tab !== 'challenges' },
    { to: '/discover?tab=challenges', label: t('challenges'), icon: IoTrophyOutline, match: (p, tab) => p.startsWith('/challenge') || (p === '/discover' && tab === 'challenges') },
    { to: '/statistics', label: t('statistics'), icon: IoStatsChartOutline, match: (p) => p === '/statistics' },
  ]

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
      <header className="sticky top-0 z-40 hidden border-b border-[var(--border-subtle)] bg-[var(--bg)] lg:block">
        {/* Holiday snow (25 Dec – 13 Jan) — falls over the header and a bit below it. */}
        <HeaderSnow />
        <div className="relative mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-8 xl:gap-9">
          <Link to="/" className="flex flex-shrink-0 items-center gap-2.5">
            <ShelfLogo className="h-6 w-6 text-[var(--text)]" />
            <span className="whitespace-nowrap text-[17px] font-semibold tracking-tight text-[var(--text)]">
              SomeShelf
            </span>
          </Link>

          <Suspense fallback={<HeaderNav items={nav} path={path} tab={null} />}>
            <HeaderNavWithTab items={nav} path={path} />
          </Suspense>

          <div className="mx-auto min-w-0 max-w-[28rem] flex-1">
            <Suspense fallback={<div className="h-10" />}>
              <HeaderSearch />
            </Suspense>
          </div>

          {/* Right cluster */}
          <div className="-ml-2 flex flex-shrink-0 items-center gap-1 xl:-ml-4">
            {isAuthenticated && (
              <Link
                to="/messages"
                aria-label={t('chatTitle')}
                className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path.startsWith('/messages') ? 'bg-[var(--surface)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
              >
                <IoChatbubbleOutline className="h-5 w-5" />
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
                aria-label={t('notifications')}
                className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/notifications' ? 'bg-[var(--surface)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
              >
                <IoNotificationsOutline className="h-5 w-5" />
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
                  <div className="animate-fade-up absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--container)] shadow-2xl">
                    <Link
                      to={userPath(display.profileId)}
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-[var(--surface)]"
                    >
                      <Avatar display={display} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold leading-tight text-[var(--text)]">{display.name}</span>
                        <span className="block truncate text-xs text-[var(--text-muted)]">@{display.handle}</span>
                      </span>
                    </Link>

                    <div className="h-px bg-[var(--border-subtle)]" />

                    <Link
                      to={`${userPath(display.profileId)}/edit`}
                      onClick={() => setAccountOpen(false)}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoPencilOutline className="h-4 w-4" />
                      {t('editProfile')}
                    </Link>
                    <Link
                      to="/friends"
                      onClick={() => setAccountOpen(false)}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoPeopleOutline className="h-4 w-4" />
                      {t('friendsLabel')}
                    </Link>
                    {isLibrarian(user?.role) && (
                      <Link
                        to="/librarians"
                        onClick={() => setAccountOpen(false)}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                      >
                        <IoBookOutline className="h-4 w-4" />
                        {t('librarians')}
                      </Link>
                    )}
                    {user?.role === 'admin' && (
                      <Link
                        to="/admin"
                        onClick={() => setAccountOpen(false)}
                        className={`flex w-full items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/admin' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                      >
                        <IoShieldCheckmarkOutline className="h-4 w-4" />
                        {t('adminPanel')}
                      </Link>
                    )}

                    <div className="h-px bg-[var(--border-subtle)]" />

                    <div className="px-2.5 py-2">
                      <p className="px-1 pb-1 text-xs font-semibold text-[var(--text-muted)]">
                        {t('language')}
                      </p>
                      <LanguageSelect value={language} onChange={setLanguage} />
                    </div>

                    <div className="h-px bg-[var(--border-subtle)]" />

                    {HORIZON_ON && (
                      <Link
                        to="/horizon"
                        onClick={() => setAccountOpen(false)}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                      >
                        <GlowingHorizon />
                        {isHorizon(user?.horizon) ? t('horizonYou') : t('horizonJoin')}
                      </Link>
                    )}

                    <Link
                      to="/about"
                      onClick={() => setAccountOpen(false)}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoInformationCircleOutline className="h-4 w-4" />
                      {t('about') || 'About'}
                    </Link>

                    <div className="h-px bg-[var(--border-subtle)]" />

                    <button
                      onClick={() => { setAccountOpen(false); askLogout() }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoLogOutOutline className="h-4 w-4" />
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
            { to: '/statistics', icon: IoStatsChartOutline, label: t('statistics') || 'Statistics', active: path === '/statistics' },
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
                <Icon className={`h-[21px] w-[21px] transition-colors duration-200 ${active ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`} />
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
              aria-expanded={profileOpen}
              className="relative flex flex-col items-center gap-1 rounded-2xl px-3 py-2"
            >
              <span
                className={`absolute inset-0 origin-center rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--border-subtle)] transition-all duration-200 ease-out ${
                  profileOpen ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
                }`}
              />
              <span className="relative flex h-6 items-center justify-center">
                {display ? <Avatar display={display} /> : <IoPersonOutline className={`h-[21px] w-[21px] transition-colors duration-200 ${profileOpen ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`} />}
                {isAuthenticated && (totalUnread > 0 || chatUnread > 0) && (
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-nonsprimary ring-2 ring-[var(--nav-bg)]" />
                )}
              </span>
              <span className={`relative text-[10px] font-medium leading-none transition-colors duration-200 ${profileOpen ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{t('profile') || 'Profile'}</span>
            </button>

            {/* Compact popover */}
            {profileOpen && (
              <div className="animate-fade-up absolute bottom-full right-0 mb-2.5 w-60 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--container)] shadow-2xl">
                {isAuthenticated && display ? (
                  <Link
                    to={userPath(display.profileId)}
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-[var(--surface)]"
                  >
                    <Avatar display={display} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold leading-tight text-[var(--text)]">{display.name}</span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">@{display.handle}</span>
                    </span>
                  </Link>
                ) : (
                  <button
                    onClick={() => { openLogin(); setProfileOpen(false) }}
                    className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface)]"
                  >
                    <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[var(--surface)] ring-1 ring-inset ring-[var(--border-subtle)]">
                      <IoPersonOutline className="h-4 w-4 text-[var(--text-muted)]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold leading-tight text-[var(--text)]">{t('login') || 'Sign in'}</span>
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
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                      >
                        <IoPencilOutline className="h-4 w-4" />
                        {t('editProfile')}
                      </Link>
                    )}
                    {user?.role === 'admin' && (
                      <Link
                        to="/admin"
                        onClick={() => setProfileOpen(false)}
                        className={`flex w-full items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/admin' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                      >
                        <IoShieldCheckmarkOutline className="h-4 w-4" />
                        {t('adminPanel')}
                      </Link>
                    )}
                    <Link
                      to="/messages"
                      onClick={() => setProfileOpen(false)}
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path.startsWith('/messages') ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                    >
                      <span className="relative flex items-center justify-center">
                        <IoChatbubbleOutline className="h-4 w-4" />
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
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/notifications' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                    >
                      <span className="relative flex items-center justify-center">
                        <IoNotificationsOutline className="h-4 w-4" />
                        {totalUnread > 0 && (
                          <span className="absolute right-0 top-0 flex h-3.5 min-w-[14px] -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-full bg-nonsprimary px-1 text-[9px] font-bold leading-none text-white">
                            {totalUnread > 99 ? '99+' : totalUnread}
                          </span>
                        )}
                      </span>
                      {t('notifications') || 'Notifications'}
                    </Link>
                    <Link
                      to="/friends"
                      onClick={() => setProfileOpen(false)}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoPeopleOutline className="h-4 w-4" />
                      {t('friendsLabel')}
                    </Link>
                  </>
                )}

                <div className="h-px bg-[var(--border-subtle)]" />

                <div className="px-2.5 py-2">
                  <LanguageSelect value={language} onChange={setLanguage} />
                </div>

                <div className="h-px bg-[var(--border-subtle)]" />

                {/* renders librarian link for authorized accounts */}
                {isLibrarian(user?.role) && (
                  <Link
                    to="/librarians"
                    onClick={() => setProfileOpen(false)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                  >
                    <IoBookOutline className="h-4 w-4" />
                    {t('librarians') || 'Librarians'}
                  </Link>
                )}

                {HORIZON_ON && (
                  <Link
                    to="/horizon"
                    onClick={() => setProfileOpen(false)}
                    className={`flex w-full items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/horizon' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                  >
                    <GlowingHorizon />
                    {isHorizon(user?.horizon) ? t('horizonYou') : t('horizonJoin')}
                  </Link>
                )}

                <Link
                  to="/about"
                  onClick={() => setProfileOpen(false)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] ${path === '/about' ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                >
                  <IoInformationCircleOutline className="h-4 w-4" />
                  {t('about') || 'About'}
                </Link>

                {isAuthenticated && (
                  <>
                    <div className="h-px bg-[var(--border-subtle)]" />
                    <button
                      onClick={() => { setProfileOpen(false); askLogout() }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <IoLogOutOutline className="h-4 w-4" />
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

  function Avatar({ display, px = 32 }: { display: { id: number; handle: string; name: string; avatar: string }; px?: number }) {
    return display.avatar ? (
      <img src={display.avatar} alt={display.name} style={{ width: px, height: px }} className="flex-shrink-0 rounded-full object-cover" />
    ) : (
      <span className="flex-shrink-0 overflow-hidden rounded-full" style={{ width: px, height: px }}>
        <BoringAvatar size={px} name={`user-${display.id}`} />
      </span>
    )
  }
}

function HeaderNav({ items, path, tab }: { items: NavItem[]; path: string; tab: string | null }) {
  return (
    <nav className="flex h-full items-stretch gap-5 xl:gap-7">
      {items.map((item) => {
        const active = item.match(path, tab)
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            className={`relative flex items-center whitespace-nowrap text-[15px] transition-colors ${
              active ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {item.label}
            {active && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-nonsprimary" />}
          </Link>
        )
      })}
    </nav>
  )
}

// Which nav item is current can depend on ?tab=, and reading it needs a Suspense boundary.
function HeaderNavWithTab(props: { items: NavItem[]; path: string }) {
  const [params] = useSearchParams()
  return <HeaderNav {...props} tab={params.get('tab')} />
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

  // "/" jumps to the search from anywhere, unless something is being written.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
      e.preventDefault()
      inputRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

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
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  const submit = () => {
    setOpen(false)
    // Already on /search: keep the chosen tab and sort for the new query.
    const search = searchParamsFor(value, isSearchPage ? params : null).toString()
    navigate({ pathname: '/search', search: search ? `?${search}` : '' })
  }

  return (
    <div ref={containerRef} className="relative">
      <IoSearchOutline className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--text-muted)]" />
      <input
        ref={inputRef}
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setValue(e.target.value); setOpen(true) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit()
          if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur() }
        }}
        placeholder={t('globalSearch')}
        aria-label={t('globalSearch')}
        className="h-10 w-full truncate rounded-full border border-[var(--border-subtle)] bg-[var(--container)] pl-10 pr-10 text-sm text-[var(--text)] outline-none transition-colors placeholder:text-[var(--placeholder)] hover:border-[var(--border)] focus:border-[var(--primary-ring)]"
      />
      {value ? (
        <button
          type="button"
          onClick={() => { setValue(''); setResults([]); inputRef.current?.focus() }}
          aria-label={t('clear') || 'Clear'}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          <IoClose className="h-4 w-4" />
        </button>
      ) : (
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border)] px-1.5 text-xs leading-5 text-[var(--text-muted)] xl:block">/</kbd>
      )}

      {open && value && (
        <div className="animate-fade-up absolute right-0 top-full z-50 mt-2 w-full min-w-[24rem] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--container)] shadow-2xl">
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