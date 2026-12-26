'use client'

import { useEffect, useRef, useState } from 'react'
import type { Activity, PostMention } from '@/services/activityService'
import type { MediaItem, ShelfStatus } from '@/types'
import { libraryService } from '@/services/libraryService'
import { useAuth } from '@/contexts/AuthContext'
import { useLoginModal } from '@/contexts/LoginModalContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { postPath } from '@/lib/paths'
import PostCardShell from '@/components/feed/PostCardShell'
import { EditPostEditor } from '@/components/feed/PostComposer'
import ReviewContent from '@/components/review/ReviewContent'
import { isShortText, workSubject } from '@/components/feed/WorkSubject'
import ShelfStatusBar from '@/components/media/ShelfStatusBar'
import FinishModal from '@/components/reading/FinishModal'

// Pasting a link leaves it as the last line of the text, under which the work
// itself is shown anyway: leave that line out. Only a line that is nothing but
// the link goes.
function withoutTrailingLink(html: string, uuid?: string) {
  if (!uuid) return html
  const link = `<a\\b[^>]*href="[^"]*${uuid}[^"]*"[^>]*>(?:(?!</a>)[\\s\\S])*</a>(?:\\s|&nbsp;)*`
  return html
    .replace(new RegExp(`<br\\s*/?>\\s*${link}</p>\\s*$`), '</p>')
    .replace(new RegExp(`<p>\\s*${link}</p>\\s*$`), '')
}

// Standalone rich-text post card: the linked books, films and series stand above
// it with one-tap shelving, and the rich-text body is the post under them.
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
  }, [body, expanded, mentions.length])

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

  // A post about one work is laid out like a review of it: the work outside, the
  // words in the bubble. Several mentions stay as a list under the text.
  const solo = !editing && mentions.length === 1 ? mentions[0] : null
  const shownBody = solo ? withoutTrailingLink(body, solo.uuid) : body
  const compact = isShortText(shownBody)
  const workOf = (m: PostMention, small: boolean) =>
    workSubject({
      work: { ...m, id: String(m.id) },
      // Side by side there's room for the author only.
      details: small
        ? ''
        : [t(m.type === 'book' ? 'book' : m.type === 'series' ? 'series' : 'film'), m.year].filter(Boolean).join(' · '),
      compact: false,
      action: onShelfChange && (
        <ShelfStatusBar
          item={shelfItemFor(m)}
          currentStatus={myByMedia?.get(m.id)?.status ?? null}
          onStatusChange={(s) => handleSetStatus(m, s)}
          variant="button"
        />
      ),
    })
  const subject = solo
    ? workSubject({
        work: { ...solo, id: String(solo.id) },
        details: [t(solo.type === 'book' ? 'book' : solo.type === 'series' ? 'series' : 'film'), solo.year].filter(Boolean).join(' · '),
        compact,
        action: workOf(solo, false).action,
      })
    : !editing && mentions.length > 1
      ? {
          row: (
            <ul
              aria-label={t('postMentions')}
              // Phones: one swipeable line, each work snapping to the left, over the
              // bubble's pointer. The spacer lets the last one get there too.
              className={`no-scrollbar flex min-w-0 snap-x snap-mandatory gap-x-3 gap-y-3 sm:gap-x-4 overflow-x-auto after:w-1/2 after:flex-shrink-0 after:content-[''] sm:grid sm:overflow-visible sm:after:hidden ${mentions.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}
            >
              {mentions.map((m, i) => {
                const work = workOf(m, true)
                // Only the covers right above the bubble can point into it (on phones
                // the bubble has the one pointer, under whichever work is first).
                const columns = mentions.length === 2 ? 2 : 3
                const onLastLine = i >= Math.floor((mentions.length - 1) / columns) * columns
                const pointer = onLastLine ? 'hidden sm:block' : 'hidden'
                return (
                  <li
                    key={m.id}
                    // A long button label ("Добавить на полку") wraps rather than being cut.
                    className="relative grid max-w-[80%] min-w-0 flex-shrink-0 snap-start grid-cols-[65px_minmax(0,1fr)] sm:w-auto items-center gap-x-2.5 [&_button_.truncate]:whitespace-normal [&_button_.truncate]:text-left [&_button_.truncate]:leading-tight sm:max-w-none"
                  >
                    {work.cover}
                    <div className="min-w-0">{work.info}</div>
                    <span
                      aria-hidden
                      className={`absolute -bottom-[18px] left-[29px] z-10 h-4 w-4 rotate-45 rounded-tl-[3px] border-l border-t border-[var(--border)] bg-[var(--container)] ${pointer}`}
                    />
                  </li>
                )
              })}
            </ul>
          ),
        }
      : undefined

  return (
    <PostCardShell
      subject={subject}
      compact={compact}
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
              content={shownBody}
              className={`text-base leading-[1.65] text-[var(--text)] ${expanded ? '' : 'line-clamp-8'}`}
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

        </>
      )}
    </PostCardShell>
  )
}
