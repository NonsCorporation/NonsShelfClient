'use client'

import { useEffect, useRef, useState } from 'react'
import { Link } from '@/lib/router'
import type { Activity, PostMention } from '@/services/activityService'
import type { MediaItem, ShelfStatus } from '@/types'
import { libraryService } from '@/services/libraryService'
import { useAuth } from '@/contexts/AuthContext'
import { useLoginModal } from '@/contexts/LoginModalContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { mediaPath, postPath } from '@/lib/paths'
import PostCardShell from '@/components/feed/PostCardShell'
import { EditPostEditor } from '@/components/feed/PostComposer'
import ReviewContent from '@/components/review/ReviewContent'
import BookCover from '@/components/media/BookCover'
import TypeBadge from '@/components/badges/TypeBadge'
import ShelfStatusBar from '@/components/media/ShelfStatusBar'
import FinishModal from '@/components/reading/FinishModal'

// Standalone rich-text post card: floating author header, rich-text body inside
// the single card surface, and a "Mentions" list of any linked books/films/series
// at the bottom with one-tap shelving.
export default function PostCard({
  a,
  commentCount = 0,
  myByMedia,
  onDeleted,
  onCountChange,
  onShelfChange,
  openComments: initialOpenComments,
}: {
  a: Activity
  commentCount?: number
  /** Viewer's library map keyed by media id, so mentioned items show their shelf status. */
  myByMedia?: Map<number, MediaItem>
  onDeleted?: (postId: number) => void
  onCountChange?: (postId: number, n: number) => void
  onShelfChange?: (item: MediaItem) => void
  openComments?: boolean
}) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { openLogin } = useLoginModal()
  const [current, setCurrent] = useState<Activity>(a)
  const [editing, setEditing] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [clamped, setClamped] = useState(false)
  const [copied, setCopied] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [finishItem, setFinishItem] = useState<MediaItem | null>(null)

  useEffect(() => {
    setCurrent(a)
  }, [a])

  const postHref = postPath(current.postUuid || current.postId)

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}${postHref}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback for contexts without clipboard API permissions.
      window.prompt(t('share'), shareUrl)
    }
  }

  const body = current.text ?? ''
  const mentions = current.mentions ?? []

  // Only show "Show more" when the rendered text is actually truncated by line-clamp.
  useEffect(() => {
    if (expanded) {
      setClamped(false)
      return
    }
    const el = bodyRef.current?.querySelector('.review-content') as HTMLElement | null
    if (!el) return
    const check = () => setClamped(el.scrollHeight > el.clientHeight + 2)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [body, expanded])

  const shelfItemFor = (m: PostMention): MediaItem =>
    myByMedia?.get(m.id) ?? {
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
    onShelfChange?.({ ...shelfItem, status })
    try {
      const updated = await libraryService.updateItem(shelfItem.id, { status })
      onShelfChange?.(updated)
    } catch {
      /* leave optimistic value */
    }
  }

  return (
    <PostCardShell
      a={current}
      commentCount={commentCount}
      openComments={initialOpenComments}
      onDeleted={onDeleted}
      onCountChange={onCountChange}
      onShare={() => void handleShare()}
      shareCopied={copied}
      onEdit={() => setEditing(true)}
      postHref={postHref}
      headerContent={<span className="flex-shrink-0 text-[var(--text-muted)]">{t('verbPosted')}</span>}
      modals={
        <FinishModal
          isOpen={!!finishItem}
          item={finishItem}
          onClose={() => setFinishItem(null)}
          onFinished={() => {
            if (!finishItem) return
            const item = finishItem
            setFinishItem(null)
            onShelfChange?.({ ...item, status: 'done' })
            libraryService
              .getItem(item.id)
              .then((full) => full && onShelfChange?.(full))
              .catch(() => {})
          }}
        />
      }
    >
      {editing ? (
        <EditPostEditor
          post={current}
          onSaved={(updated) => {
            setCurrent(updated)
            setEditing(false)
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          {/* Rich-text body */}
          <div ref={bodyRef}>
            <ReviewContent
              content={body}
              className={`text-[15px] leading-6 text-[var(--text)] ${expanded ? '' : 'line-clamp-8'}`}
            />
            {!expanded && clamped && (
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="mt-1.5 text-sm font-medium text-nonsprimary hover:underline"
              >
                {t('showMore')}
              </button>
            )}
          </div>

          {/* Mentions: linked books, films, and series */}
          {mentions.length > 0 && (
            <div className="mt-3.5 border-t border-[var(--divider)] pt-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                {t('postMentions')}
              </p>
              <div className="flex flex-col divide-y divide-[var(--divider)]">
                {mentions.map((m) => {
                  const to = mediaPath({ type: m.type, uuid: m.uuid, id: String(m.id) })
                  const typeLabel = m.type === 'book' ? t('book') : m.type === 'series' ? t('series') : t('film')
                  const shelfItem = shelfItemFor(m)
                  const myStatus = myByMedia?.get(m.id)?.status ?? null

                  return (
                    <div key={m.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                      <Link to={to} className="relative block aspect-[2/3] w-9 flex-shrink-0">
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

                      {onShelfChange && (
                        <div className="hidden flex-shrink-0 sm:block">
                          <ShelfStatusBar
                            item={shelfItem}
                            currentStatus={myStatus}
                            onStatusChange={(s) => handleSetStatus(m, s)}
                            variant="button"
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
    </PostCardShell>
  )
}
