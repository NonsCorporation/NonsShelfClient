import { useEffect, useState } from 'react'
import { Link } from '@/lib/router'
import { IoChatbubblesOutline, IoChevronDown } from 'react-icons/io5'
import { getComments, type FeedComment } from '@/services/commentService'
import { userPath } from '@/lib/paths'
import { isHorizon } from '@/lib/horizon'
import UserBadges from '@/components/badges/UserBadges'
import { useLanguage } from '@/contexts/LanguageContext'
import BoringAvatar from '@/components/ui/BoringAvatar'
import CommentMenu from '@/components/feed/CommentMenu'

// The post's top (oldest) comment, shown under the like/comment footer as a
// preview — full text (clamped with "show more" past a few lines, not cut off
// mid-sentence), a link to open the full thread and a three-dots menu (copy /
// reply / report).
export default function CommentPreview({
  postId,
  commentCount,
  onViewAll,
  collapsed = false,
}: {
  postId: number
  commentCount: number
  onViewAll: () => void
  /** The full thread is open: fold the preview away (animated) instead of removing it. */
  collapsed?: boolean
}) {
  const { t } = useLanguage()
  const [comment, setComment] = useState<FeedComment | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    getComments(postId).then((rows) => {
      if (cancelled) return
      setComment(rows.find((c) => c.parent_id == null) ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [postId])

  if (!comment) return null

  return (
    // Collapses (rather than vanishing) while the full thread opens below it, so the
    // post doesn't jump: the thread grows as this shrinks. Inert while collapsed.
    <div
      aria-hidden={collapsed}
      {...({ inert: collapsed } as object)}
      className={`grid transition-[grid-template-rows] duration-300 ease-out ${collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}
    >
    <div className={`overflow-hidden transition-opacity duration-200 ${collapsed ? 'opacity-0' : 'opacity-100'}`}>
    {/* Same avatar size and gap as a comment in the thread, so it stays put when the thread opens. */}
    <div className="mt-2 flex items-start gap-2.5">
      <span className="flex-shrink-0 overflow-hidden rounded-full" style={{ width: 28, height: 28 }}>
        {comment.author.avatar_url ? (
          <img src={comment.author.avatar_url} alt={comment.author.name} className="h-full w-full object-cover" />
        ) : (
          <BoringAvatar size={28} name={`user-${comment.author.id}`} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="rounded-xl rounded-tl-[4px] bg-[var(--surface)] px-3 py-2">
          <div className="flex items-start justify-between gap-2">
            <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px]">
              <Link to={userPath(comment.author.username)} className="font-semibold text-[var(--text)] hover:underline">
                {comment.author.name}
              </Link>
              <UserBadges horizon={isHorizon(comment.author.horizon)} size="sm" />
            </p>
            <CommentMenu body={comment.body} onReply={onViewAll} className="-mr-1 flex-shrink-0" />
          </div>
          <p className={`whitespace-pre-wrap break-words text-sm leading-5 text-[var(--text)] ${expanded ? '' : 'line-clamp-3'}`}>
            {comment.body}
          </p>
          {!expanded && comment.body.length > 140 && (
            <button type="button" onClick={() => setExpanded(true)} className="text-xs font-medium text-nonsprimary hover:underline">
              {t('showMore')}
            </button>
          )}
        </div>

        {/* With one comment it's already all here; the footer's button opens the thread. */}
        {commentCount > 1 && (
          <button type="button" onClick={onViewAll} className="mt-1 ml-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]">
            <IoChatbubblesOutline aria-hidden className="h-3.5 w-3.5" />
            {t('viewAllComments', { count: commentCount })}
            <IoChevronDown aria-hidden className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
    </div>
    </div>
  )
}
