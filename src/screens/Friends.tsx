'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { IoCheckmark, IoChatbubbleOutline, IoClose, IoLinkOutline, IoPeopleOutline, IoPersonAddOutline, IoSearchOutline } from 'react-icons/io5'
import Layout from '../components/layout/Layout'
import BoringAvatar from '../components/ui/BoringAvatar'
import ConfirmModal from '../components/ui/ConfirmModal'
import { chatRef } from '../components/chat/chatFormat'
import { useAuth } from '../contexts/AuthContext'
import { useChat } from '../contexts/ChatContext'
import { useLanguage } from '../contexts/LanguageContext'
import { Link, useNavigate } from '@/lib/router'
import {
  acceptFriendRequest,
  cancelFriendRequest,
  listFriendships,
  rejectFriendRequest,
  removeFriend,
  type FriendEntry,
} from '../services/friendshipService'

// /friends — everyone you're friends with, plus the requests waiting on you
// and the ones you've sent. Searching for new people lives on /search?tab=users.

function Person({ p, children }: { p: FriendEntry; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-[var(--surface)]">
      <Link to={`/u/${p.username}`} className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex-shrink-0 overflow-hidden rounded-full" style={{ width: 44, height: 44 }}>
          {p.avatarUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={p.avatarUrl} alt="" className="h-full w-full object-cover" />
            : <BoringAvatar size={44} name={p.username} />}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-[var(--text)]">{p.name}</span>
          <span className="block truncate text-xs text-[var(--text-muted)]">@{p.username}</span>
        </span>
      </Link>
      <div className="flex flex-shrink-0 items-center gap-1.5">{children}</div>
    </li>
  )
}

const iconBtn =
  'flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--container)] hover:text-[var(--text)] disabled:opacity-50'

export default function FriendsPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { startDirect } = useChat()
  const navigate = useNavigate()

  const [friends, setFriends] = useState<FriendEntry[]>([])
  const [incoming, setIncoming] = useState<FriendEntry[]>([])
  const [sent, setSent] = useState<FriendEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [removing, setRemoving] = useState<FriendEntry | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const meId = user?.id
  const load = useCallback(async () => {
    if (!meId) return
    const [f, i, s] = await Promise.all([
      listFriendships('friends', meId),
      listFriendships('pending', meId),
      listFriendships('sent', meId),
    ])
    setFriends(f)
    setIncoming(i)
    setSent(s)
    setLoaded(true)
  }, [meId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  // Runs one request action and refreshes the lists afterwards.
  const act = async (key: string, fn: () => Promise<boolean>) => {
    setBusy(key)
    setError(null)
    const ok = await fn()
    if (!ok) setError(t('friendsActionFailed'))
    await load()
    setBusy(null)
  }

  const message = async (p: FriendEntry) => {
    if (!user || busy) return
    setBusy(`msg:${p.username}`)
    setError(null)
    const r = await startDirect(p.userId)
    setBusy(null)
    if (r.ok) navigate(`/messages?chat=${chatRef(r.data, user.id)}`)
    else setError(r.code === 'messages_not_allowed' ? t('chatNotAllowed') : r.error)
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '')
    if (!q) return friends
    return friends.filter((f) => f.name.toLowerCase().includes(q) || f.username.toLowerCase().includes(q))
  }, [friends, query])

  const copyInvite = () => {
    navigator.clipboard?.writeText(window.location.origin).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  return (
    <Layout>
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--text)]">{t('friendsLabel')}</h1>
            {loaded && friends.length > 0 && (
              <p className="mt-0.5 text-sm text-[var(--text-muted)]">{friends.length}</p>
            )}
          </div>
          <Link
            to="/search?tab=users"
            className="inline-flex items-center gap-1.5 rounded-full bg-nonsprimary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-nonsprimaryfocus"
          >
            <IoPersonAddOutline className="h-4 w-4" />
            {t('friendsFind')}
          </Link>
        </div>

        {error && <p className="mb-4 rounded-xl bg-[var(--surface)] px-4 py-2 text-sm text-red-400">{error}</p>}

        {!loaded ? (
          <ul className="flex flex-col gap-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <li key={i} className="flex items-center gap-3 px-2 py-2">
                <span className="h-11 w-11 animate-pulse rounded-full bg-[var(--surface)]" />
                <span className="h-4 w-40 animate-pulse rounded bg-[var(--surface)]" />
              </li>
            ))}
          </ul>
        ) : (
          <>
            {incoming.length > 0 && (
              <section className="mb-8">
                <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  {t('friendsRequests')} · {incoming.length}
                </h2>
                <ul className="flex flex-col gap-0.5">
                  {incoming.map((p) => (
                    <Person key={p.username} p={p}>
                      <button
                        onClick={() => act(`acc:${p.username}`, () => acceptFriendRequest(p.username))}
                        disabled={busy !== null}
                        className="inline-flex items-center gap-1 rounded-full bg-nonsprimary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-nonsprimaryfocus disabled:opacity-50"
                      >
                        <IoCheckmark className="h-3.5 w-3.5" />
                        {t('acceptRequest')}
                      </button>
                      <button
                        onClick={() => act(`rej:${p.username}`, () => rejectFriendRequest(p.username))}
                        disabled={busy !== null}
                        aria-label={t('declineRequest')}
                        title={t('declineRequest')}
                        className={iconBtn}
                      >
                        <IoClose className="h-4 w-4" />
                      </button>
                    </Person>
                  ))}
                </ul>
              </section>
            )}

            <section className="mb-8">
              {friends.length > 6 && (
                <div className="relative mb-3">
                  <IoSearchOutline className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('friendsSearch')}
                    className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] py-2 pl-10 pr-4 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:border-nonsprimary"
                  />
                </div>
              )}

              {friends.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-2xl bg-[var(--surface)] px-4 py-12 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary-soft)]">
                    <IoPeopleOutline className="h-7 w-7 text-nonsprimary" />
                  </div>
                  <p className="max-w-sm px-6 text-sm leading-6 text-[var(--text-muted)]">{t('friendsPageEmpty')}</p>
                  <button
                    onClick={copyInvite}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--container)]"
                  >
                    {copied ? <IoCheckmark className="h-4 w-4" /> : <IoLinkOutline className="h-4 w-4" />}
                    {t(copied ? 'copied' : 'copyInviteLink')}
                  </button>
                </div>
              ) : shown.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--text-muted)]">{t('friendsNoMatch')}</p>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {shown.map((p) => (
                    <Person key={p.username} p={p}>
                      <button
                        onClick={() => message(p)}
                        disabled={busy !== null}
                        aria-label={t('chatMessageButton')}
                        title={t('chatMessageButton')}
                        className={iconBtn}
                      >
                        <IoChatbubbleOutline className="h-[18px] w-[18px]" />
                      </button>
                      <button
                        onClick={() => setRemoving(p)}
                        disabled={busy !== null}
                        aria-label={t('removeFriend')}
                        title={t('removeFriend')}
                        className={iconBtn}
                      >
                        <IoClose className="h-4 w-4" />
                      </button>
                    </Person>
                  ))}
                </ul>
              )}
            </section>

            {sent.length > 0 && (
              <section className="mb-8">
                <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  {t('friendsSent')} · {sent.length}
                </h2>
                <ul className="flex flex-col gap-0.5">
                  {sent.map((p) => (
                    <Person key={p.username} p={p}>
                      <button
                        onClick={() => act(`can:${p.username}`, () => cancelFriendRequest(p.username))}
                        disabled={busy !== null}
                        className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text)] disabled:opacity-50"
                      >
                        {t('cancelRequest')}
                      </button>
                    </Person>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      {removing && (
        <ConfirmModal
          title={t('removeFriend')}
          message={t('friendsRemoveConfirm').replace('{name}', removing.name)}
          confirmText={t('removeFriend')}
          cancelText={t('cancel')}
          busy={busy === `rm:${removing.username}`}
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const target = removing
            await act(`rm:${target.username}`, () => removeFriend(target.username))
            setRemoving(null)
          }}
        />
      )}
    </Layout>
  )
}
