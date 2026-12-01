'use client'

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from '@/lib/router'
import { getPost, type Activity, type PostMention } from '@/services/activityService'
import { deletePost } from '@/services/commentService'
import { libraryService } from '@/services/libraryService'
import type { MediaItem, ShelfStatus } from '@/types'
import { useAuth } from '@/contexts/AuthContext'
import { useLoginModal } from '@/contexts/LoginModalContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { mediaPath, postPath, userPath } from '@/lib/paths'
import Layout from '@/components/layout/Layout'
import BoringAvatar from '@/components/ui/BoringAvatar'
import UserHoverCard from '@/components/ui/UserHoverCard'
import UserBadges from '@/components/badges/UserBadges'
import DropdownMenu, { type MenuItem } from '@/components/ui/DropdownMenu'
import ConfirmModal from '@/components/ui/ConfirmModal'
import { EditPostEditor } from '@/components/feed/PostComposer'
import ReviewContent from '@/components/review/ReviewContent'
import BookCover from '@/components/media/BookCover'
import TypeBadge from '@/components/badges/TypeBadge'
import ShelfStatusBar from '@/components/media/ShelfStatusBar'
import FinishModal from '@/components/reading/FinishModal'
import LikeButton from '@/components/feed/LikeButton'
import CommentThread from '@/components/feed/CommentThread'
import ActivityCard from '@/components/feed/ActivityCard'
import ChallengeActivityCard from '@/components/challenges/ChallengeActivityCard'
import BingoActivityCard from '@/components/bingo/BingoActivityCard'
import OfficialBadge from '@/components/official/OfficialBadge'
import {
  IoArrowBack,
  IoChatbubbleOutline,
  IoCheckmark,
  IoHeartOutline,
  IoPencilOutline,
  IoShareOutline,
  IoTrashOutline,
} from 'react-icons/io5'

const ACTION_BTN =
  'inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors hover:bg-[var(--surface-hover)]'

function formatFullDate(unixSeconds: number, lang: string): string {
  try {
    const locale = lang === 'ru' ? 'ru-RU' : lang === 'ro' ? 'ro-RO' : 'en-US'
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(unixSeconds * 1000))
  } catch {
    return ''
  }
}

export default function PostDetail() {
  const { uuid } = useParams<{ uuid: string }>()
  const navigate = useNavigate()
  const { t, language } = useLanguage()
  const { user } = useAuth()
  const { openLogin } = useLoginModal()

  const [post, setPost] = useState<Activity | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [commentCount, setCommentCount] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [myLibrary, setMyLibrary] = useState<MediaItem[]>([])
  const [finishItem, setFinishItem] = useState<MediaItem | null>(null)

  useEffect(() => {
    if (!uuid) {
      setNotFound(true)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setNotFound(false)
    getPost(uuid)
      .then((res) => {
        if (cancelled) return
        if (!res) {
          setPost(null)
          setNotFound(true)
        } else {
          setPost(res)
        }
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setPost(null)
        setNotFound(true)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [uuid])

  // Load viewer's library so mentioned works / attached media reflect shelf state.
  useEffect(() => {
    if (!user) {
      setMyLibrary([])
      return
    }
    let cancelled = false
    libraryService
      .getItems()
      .then((items) => {
        if (!cancelled) setMyLibrary(items)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user])

  const myByMedia = useMemo(() => {
    const m = new Map<number, MediaItem>()
    for (const item of myLibrary) m.set(Number(item.id), item)
    return m
  }, [myLibrary])

  const handleShelfChange = (updated: MediaItem) => {
    setMyLibrary((prev) => {
      const exists = prev.some((it) => it.id === updated.id)
      return exists ? prev.map((it) => (it.id === updated.id ? updated : it)) : [updated, ...prev]
    })
  }

  const handleShare = async () => {
    if (!post) return
    const shareUrl = `${window.location.origin}${postPath(post.postUuid || post.postId)}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(t('share'), shareUrl)
    }
  }

  const confirmDelete = async () => {
    if (!post) return
    setDeleting(true)
    try {
      await deletePost(post.postId)
      setConfirmingDelete(false)
      navigate('/')
    } catch {
      setDeleting(false)
    }
  }

  const shelfItemFor = (m: PostMention): MediaItem =>
    myByMedia.get(m.id) ?? {
      id: String(m.id),
      uuid: m.uuid,
      type: m.type,
      title: m.title,
      author: m.author ?? '',
      coverUrl: m.coverUrl,
      year: m.year,
    }

  const handleSetStatus = async (m: PostMention, status: ShelfStatus) => {
    if (!user) {
      openLogin('shelf')
      return
    }
    const shelfItem = shelfItemFor(m)
    if (status === 'done') {
      setFinishItem(shelfItem)
      return
    }
    handleShelfChange({ ...shelfItem, status })
    try {
      const updated = await libraryService.updateItem(shelfItem.id, { status })
      handleShelfChange(updated)
    } catch {
      /* leave optimistic value */
    }
  }

  const backBar = (
    <div className="mb-5 flex items-center justify-between">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 -ml-2 text-sm font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
      >
        <IoArrowBack className="h-4 w-4" />
        <span>{t('backToFeed')}</span>
      </Link>
    </div>
  )

  if (loading) {
    return (
      <Layout>
        <div className="mx-auto max-w-2xl px-4 pb-16 pt-5 sm:px-6">
          {backBar}
          <div className="animate-pulse space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-[var(--container-2)]" />
              <div className="space-y-1.5">
                <div className="h-3.5 w-32 rounded bg-[var(--container-2)]" />
                <div className="h-3 w-24 rounded bg-[var(--container-2)]" />
              </div>
            </div>
            <div className="h-40 rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)]" />
          </div>
        </div>
      </Layout>
    )
  }

  if (notFound || !post) {
    return (
      <Layout>
        <div className="mx-auto max-w-2xl px-4 pb-16 pt-5 sm:px-6">
          {backBar}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] px-6 py-12 text-center">
            <h1 className="text-lg font-semibold text-[var(--text)]">{t('postNotFound')}</h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">{t('postNotFoundDesc')}</p>
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-nonsprimary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-nonsprimaryfocus"
            >
              {t('backToFeed')}
            </Link>
          </div>
        </div>
      </Layout>
    )
  }

  // Non-standalone feed posts (review, rating, challenge, bingo) opened via /post/<uuid>
  // render with their native card and the discussion thread expanded.
  if (post.type !== 'post') {
    return (
      <Layout>
        <div className="mx-auto max-w-2xl px-4 pb-16 pt-5 sm:px-6">
          {backBar}
          {post.type === 'challenge_joined' ? (
            <ChallengeActivityCard
              a={post}
              openComments
              onDeleted={() => navigate('/')}
            />
          ) : post.type === 'bingo_finished' ? (
            <BingoActivityCard
              a={post}
              openComments
              onDeleted={() => navigate('/')}
            />
          ) : (
            <ActivityCard
              a={post}
              openComments
              myItem={myByMedia.get(post.mediaId)}
              onShelfChange={handleShelfChange}
              onDeleted={() => navigate('/')}
            />
          )}
        </div>
      </Layout>
    )
  }

  const profileTo = userPath(post.user.handle || post.user.uuid || '')
  const canDelete = !!user && (user.id === post.userId || user.role === 'admin')
  const mentions = post.mentions ?? []
  const fullDate = formatFullDate(post.at, language)

  const menuItems: MenuItem[] = [
    {
      label: copied ? t('copied') : t('share'),
      icon: copied ? <IoCheckmark className="h-4 w-4 text-nonsprimary" /> : <IoShareOutline className="h-4 w-4" />,
      onClick: () => void handleShare(),
    },
  ]
  if (canDelete) {
    menuItems.push({
      label: t('edit'),
      icon: <IoPencilOutline className="h-4 w-4" />,
      onClick: () => setEditing(true),
    })
    menuItems.push({
      label: t('removeFromFeed'),
      icon: <IoTrashOutline className="h-4 w-4" />,
      danger: true,
      divider: true,
      onClick: () => setConfirmingDelete(true),
    })
  }

  return (
    <Layout>
      <div className="mx-auto max-w-2xl px-4 pb-16 pt-5 sm:px-6">
      {backBar}

      {/* Author header */}
      <div className="mb-4 flex items-center gap-3">
        {post.official ? (
          <Link
            to="/official"
            className="flex-shrink-0 overflow-hidden rounded-full transition-opacity hover:opacity-90"
            style={{ width: 40, height: 40 }}
            title="SomeShelf"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/shelf.svg" alt="SomeShelf" className="h-10 w-10 rounded-full object-cover" />
          </Link>
        ) : (
          <UserHoverCard username={post.user.handle}>
            <Link
              to={profileTo}
              className="flex-shrink-0 overflow-hidden rounded-full"
              style={{ width: 40, height: 40 }}
              title={post.user.name}
            >
              {post.user.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={post.user.avatarUrl} alt={post.user.name} className="h-10 w-10 rounded-full object-cover" />
              ) : (
                <BoringAvatar size={40} name={`user-${post.userId}`} />
              )}
            </Link>
          </UserHoverCard>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[15px] leading-5 text-[var(--text)]">
            {post.official ? (
              <>
                <Link to="/official" className="font-semibold hover:underline">
                  SomeShelf
                </Link>
                <OfficialBadge />
              </>
            ) : (
              <>
                <UserHoverCard username={post.user.handle}>
                  <Link to={profileTo} className="font-semibold hover:underline">
                    {post.user.name}
                  </Link>
                </UserHoverCard>
                <UserBadges role={post.user.role} horizon={post.user.horizon} />
              </>
            )}
            <span className="text-sm text-[var(--text-muted)]">{t('verbPosted')}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--text-muted)]">
            {!post.official && post.user.handle && <span>@{post.user.handle}</span>}
            {!post.official && post.user.handle && fullDate && <span>·</span>}
            {fullDate && <time dateTime={new Date(post.at * 1000).toISOString()}>{fullDate}</time>}
          </div>
        </div>

        <DropdownMenu
          className="flex-shrink-0"
          items={menuItems}
        />
      </div>

      {/* Full post body & mentions */}
      <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] p-5 sm:p-6">
        {editing ? (
          <EditPostEditor
            post={post}
            onSaved={(updated) => {
              setPost(updated)
              setEditing(false)
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <ReviewContent
              content={post.text ?? ''}
              className="text-[15.5px] leading-7 text-[var(--text)]"
            />

            {mentions.length > 0 && (
              <div className="mt-5 border-t border-[var(--divider)] pt-4">
                <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  {t('postMentions')}
                </p>
                <div className="flex flex-col divide-y divide-[var(--divider)]">
                  {mentions.map((m) => {
                    const to = mediaPath({ type: m.type, uuid: m.uuid, id: String(m.id) })
                    const typeLabel = m.type === 'book' ? t('book') : m.type === 'series' ? t('series') : t('film')
                    const shelfItem = shelfItemFor(m)
                    const myStatus = myByMedia.get(m.id)?.status ?? null

                    return (
                      <div key={m.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                        <Link to={to} className="relative block aspect-[2/3] w-10 flex-shrink-0">
                          <BookCover
                            url={m.coverUrl}
                            title={m.title}
                            author={m.author}
                            alt={m.title}
                            className="h-full w-full rounded-md object-cover shadow-sm"
                          />
                          <TypeBadge type={m.type} position="top-0.5 right-0.5" size="h-3.5 w-3.5" iconSize="h-2 w-2" />
                        </Link>

                        <div className="min-w-0 flex-1">
                          <Link
                            to={to}
                            className="block truncate text-sm font-semibold text-[var(--text)] transition-colors hover:text-nonsprimary"
                          >
                            {m.title}
                          </Link>
                          <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                            {m.author && (
                              <>
                                {m.makerUuid ? (
                                  <Link to={`/p/${m.makerUuid}`} className="text-[var(--text)]/80 hover:text-nonsprimary hover:underline">
                                    {m.author}
                                  </Link>
                                ) : (
                                  <span className="text-[var(--text)]/80">{m.author}</span>
                                )}
                                {' · '}
                              </>
                            )}
                            <span className="uppercase tracking-wide">
                              {typeLabel}
                              {m.year ? ` · ${m.year}` : ''}
                            </span>
                          </p>
                        </div>

                        <div className="hidden flex-shrink-0 sm:block">
                          <ShelfStatusBar
                            item={shelfItem}
                            currentStatus={myStatus}
                            onStatusChange={(s) => handleSetStatus(m, s)}
                            variant="button"
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </article>

      {/* Action bar */}
      <div className="mt-2.5 flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1">
          {user ? (
            <LikeButton postId={post.postId} className={`-ml-2 ${ACTION_BTN}`} />
          ) : (
            <button
              type="button"
              onClick={() => openLogin()}
              className={`-ml-2 ${ACTION_BTN} text-[var(--text-muted)] hover:text-[var(--text)]`}
            >
              <IoHeartOutline className="h-[17px] w-[17px]" />
            </button>
          )}
          <a
            href="#discussion"
            className={`${ACTION_BTN} text-[var(--text-muted)] hover:text-[var(--text)]`}
          >
            <IoChatbubbleOutline className="h-[17px] w-[17px]" />
            {commentCount != null && commentCount > 0 && (
              <span className="tabular-nums">{commentCount}</span>
            )}
          </a>
        </div>

        <button
          type="button"
          onClick={() => void handleShare()}
          className={`-mr-2 ${ACTION_BTN} ${
            copied ? 'text-emerald-500' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
          title={copied ? t('copied') : t('share')}
          aria-label={copied ? t('copied') : t('share')}
        >
          {copied ? (
            <IoCheckmark className="h-[17px] w-[17px]" />
          ) : (
            <IoShareOutline className="h-[17px] w-[17px]" />
          )}
          <span className="text-xs font-medium">{copied ? t('copied') : t('share')}</span>
        </button>
      </div>

      {/* Discussion section */}
      <section id="discussion" className="mt-6 border-t border-[var(--divider)] pt-5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-[var(--text)]">{t('postDiscussion')}</h2>
          {commentCount != null && commentCount > 0 && (
            <span className="rounded-full bg-[var(--container-2)] px-2 py-0.5 text-xs font-medium tabular-nums text-[var(--text-muted)]">
              {commentCount}
            </span>
          )}
        </div>

        <CommentThread
          postId={post.postId}
          onCountChange={(n) => setCommentCount(n)}
        />

        {commentCount === 0 && (
          <p className="mt-3 text-sm text-[var(--text-muted)]">{t('noCommentsYet')}</p>
        )}

        {!user && (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => openLogin()}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--container)] px-4 py-2 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              {t('signInToDiscuss')}
            </button>
          </div>
        )}
      </section>

      <FinishModal
        isOpen={!!finishItem}
        item={finishItem}
        onClose={() => setFinishItem(null)}
        onFinished={() => {
          if (!finishItem) return
          const item = finishItem
          setFinishItem(null)
          handleShelfChange({ ...item, status: 'done' })
          libraryService
            .getItem(item.id)
            .then((full) => full && handleShelfChange(full))
            .catch(() => {})
        }}
      />

      {confirmingDelete && (
        <ConfirmModal
          title={t('removeFromFeed')}
          message={t('removeFromFeedConfirm')}
          confirmText={deleting ? t('deleting') : t('delete')}
          variant="danger"
          busy={deleting}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={confirmDelete}
        />
      )}
      </div>
    </Layout>
  )
}
