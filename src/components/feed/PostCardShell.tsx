import { useState, type ReactNode } from 'react'
import { Link } from '@/lib/router'
import type { Activity } from '@/services/activityService'
import { deletePost } from '@/services/commentService'
import { useAuth } from '@/contexts/AuthContext'
import { useLoginModal } from '@/contexts/LoginModalContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { usePreferences } from '@/contexts/PreferencesContext'
import { userPath } from '@/lib/paths'
import BoringAvatar from '@/components/ui/BoringAvatar'
import UserHoverCard from '@/components/ui/UserHoverCard'
import UserBadges from '@/components/badges/UserBadges'
import DropdownMenu, { type MenuItem } from '@/components/ui/DropdownMenu'
import ConfirmModal from '@/components/ui/ConfirmModal'
import ReactionBanner from '@/components/feed/ReactionBanner'
import LikeButton from '@/components/feed/LikeButton'
import CommentPreview from '@/components/feed/CommentPreview'
import CommentThread from '@/components/feed/CommentThread'
import OfficialBadge from '@/components/official/OfficialBadge'
import { IoChatbubbleOutline, IoCheckmark, IoChevronUp, IoPencilOutline, IoShareOutline, IoTrashOutline } from 'react-icons/io5'

const FOOTER_BTN =
  'inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg px-2 font-medium transition-colors hover:bg-[var(--surface-hover)] [&>span:empty]:hidden'

// Shared chrome for all feed post cards (media, challenge, bingo):
// reaction banner, author header, unified footer (like · comment · share),
// top-comment preview, animated comment thread, and delete confirmation.
export default function PostCardShell({
  a,
  headerContent,
  aboveCard,
  subject,
  compact = false,
  children,
  commentCount = 0,
  openComments: initialOpenComments,
  onDeleted,
  onCountChange,
  onShare,
  shareCopied = false,
  onEdit,
  postHref,
  modals,
}: {
  a: Activity
  /** Rendered inline right after the author's name and badge. */
  headerContent: ReactNode
  /** Optional content floating between the author row and the card (e.g. review text). */
  aboveCard?: ReactNode
  /** The work the post is about, drawn outside the card. */
  subject?:
    | { cover: ReactNode; info: ReactNode; action?: ReactNode; row?: never }
    /** Several works, laid out by the caller above the bubble. */
    | { row: ReactNode; cover?: never; info?: never; action?: never }
  /** Little to say about the subject (a rating, a finish, a short review): cover
   *  and note sit side by side, with the title inside the note. */
  compact?: boolean
  children: ReactNode
  commentCount?: number
  openComments?: boolean
  onDeleted?: (postId: number) => void
  onCountChange?: (postId: number, n: number) => void
  /** When provided, renders a share action in the footer and the 3-dot menu. */
  onShare?: () => void
  /** Shows a brief copied-link confirmation state on the share action. */
  shareCopied?: boolean
  /** When provided (and the viewer is the owner or an admin), adds an Edit item to the 3-dot menu. */
  onEdit?: () => void
  /** Optional permalink for the post's timestamp (e.g. /post/<uuid>). */
  postHref?: string
  /** Extra modals owned by the specific card type (ShareModal, FinishModal, etc.). */
  modals?: ReactNode
}) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { openLogin } = useLoginModal()
  const { showActivityReactions } = usePreferences()

  // Only gates the banner when *I* am the reactor (my own like/repost/comment on
  // someone else's post) — other people's reactions are unaffected by my setting.
  const showReactionBanner =
    a.userReactionPayload && (a.userReactionPayload.actorId !== user?.id || showActivityReactions)

  const [showComments, setShowComments] = useState(initialOpenComments ?? false)
  // Once opened, CommentThread stays mounted (just visually collapsed) so
  // toggling it closed and back open animates smoothly instead of re-fetching.
  const [commentsMounted, setCommentsMounted] = useState(initialOpenComments ?? false)
  const toggleComments = () => {
    setShowComments((v) => !v)
    setCommentsMounted(true)
  }

  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // The post owner (or an admin) may remove it from the feed; the server enforces.
  const canDelete = !!user && (user.id === a.userId || user.role === 'admin')

  const confirmDelete = async () => {
    setDeleting(true)
    try {
      await deletePost(a.postId)
      setConfirmingDelete(false)
      onDeleted?.(a.postId)
    } catch {
      setDeleting(false)
    }
  }

  const profileTo = userPath(a.user.handle || a.user.uuid || '')

  const menuItems: MenuItem[] = []
  if (onShare) {
    menuItems.push({
      label: shareCopied ? t('copied') : t('share'),
      icon: shareCopied ? <IoCheckmark className="h-4 w-4 text-nonsprimary" /> : <IoShareOutline className="h-4 w-4" />,
      onClick: onShare,
    })
  }
  if (onEdit && canDelete) {
    menuItems.push({
      label: t('edit'),
      icon: <IoPencilOutline className="h-4 w-4" />,
      onClick: onEdit,
    })
  }
  if (canDelete) {
    menuItems.push({
      label: t('removeFromFeed'),
      icon: <IoTrashOutline className="h-4 w-4" />,
      danger: true,
      divider: menuItems.length > 0,
      onClick: () => setConfirmingDelete(true),
    })
  }

  const small = !!subject && !subject.row && compact
  const avatarSize = small ? 28 : 40
  const hasBody = !!(aboveCard || children)

  return (
    // With a subject (a book or film), it stands on the page and the post is a
    // note attached to it; without one, the post is an ordinary card.
    <article
      className={
        subject?.row
          ? 'flex flex-col gap-3 py-2'
          : small
          ? 'grid grid-cols-[65px_minmax(0,1fr)] grid-rows-[auto_1fr] items-start gap-x-3.5 gap-y-1.5 sm:grid-cols-[81px_minmax(0,1fr)]'
          : subject
            ? 'grid grid-cols-[65px_minmax(0,1fr)] gap-x-3.5 gap-y-3 py-2'
            : 'rounded-xl border border-[var(--border-subtle)] bg-[var(--container)] px-4 pb-2.5 pt-4'
      }
    >
      {subject &&
        (subject.row ?? (
          <>
            <div className={small ? 'row-span-2' : ''}>{subject.cover}</div>
            <div className={small ? 'min-w-0' : 'min-w-0 self-center'}>{subject.info}</div>
          </>
        ))}
      <div className={small ? 'relative min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--container)] px-3.5 pb-1.5 pt-2.5' : subject ? 'relative min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--container)] col-span-2 px-4 pb-2 pt-3.5' : 'contents'}>
      {subject && (
        <span
          aria-hidden
          className={`absolute h-4 w-4 rotate-45 border-l border-[var(--border)] bg-[var(--container)] ${small ? '-left-[9px] top-4 rounded-bl-[3px] border-b' : '-top-[9px] left-[28px] rounded-tl-[3px] border-t'} ${subject.row ? 'sm:hidden' : ''}`}
        />
      )}
      {/* Floating author row on the page canvas, above the post card */}
      <div className={small ? 'mb-1' : hasBody ? 'mb-3' : ''}>
        {showReactionBanner && <ReactionBanner payload={a.userReactionPayload!} />}

        <div className="flex items-center gap-3">
          {a.official ? (
            <Link
              to="/official"
              className="flex-shrink-0 overflow-hidden rounded-full transition-opacity hover:opacity-90"
              style={{ width: avatarSize, height: avatarSize }}
              title="SomeShelf"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/shelf.svg" alt="SomeShelf" className="h-full w-full rounded-full object-cover" />
            </Link>
          ) : (
            <UserHoverCard username={a.user.handle}>
              <Link
                to={profileTo}
                className="block flex-shrink-0 overflow-hidden rounded-full"
                style={{ width: avatarSize, height: avatarSize }}
                title={a.user.name}
              >
                {a.user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.user.avatarUrl} alt={a.user.name} loading="lazy" className="h-full w-full rounded-full object-cover" />
                ) : (
                  <BoringAvatar size={avatarSize} name={`user-${a.userId}`} />
                )}
              </Link>
            </UserHoverCard>
          )}

          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[15px] leading-5 text-[var(--text)]">
            {a.official ? (
              <>
                <Link to="/official" className="flex-shrink-0 font-semibold hover:underline">
                  SomeShelf
                </Link>
                <OfficialBadge />
              </>
            ) : (
              <>
                <UserHoverCard username={a.user.handle}>
                  <Link to={profileTo} className="flex-shrink-0 font-semibold hover:underline">
                    {a.user.name}
                  </Link>
                </UserHoverCard>
                <UserBadges role={a.user.role} horizon={a.user.horizon} />
              </>
            )}
            {headerContent}
          </div>

          <div className="flex flex-shrink-0 items-center gap-1">
            {postHref ? (
              <Link
                to={postHref}
                className="text-xs tabular-nums text-[var(--text-muted)] transition-colors hover:text-[var(--text)] hover:underline"
              >
                {a.timeAgo}
              </Link>
            ) : (
              <span className="text-xs tabular-nums text-[var(--text-muted)]">{a.timeAgo}</span>
            )}
            {menuItems.length > 0 && (
              <DropdownMenu
                className="-mr-2 flex-shrink-0"
                items={menuItems}
              />
            )}
          </div>
        </div>
      </div>

      {/* Optional commentary floating between author and attachment card */}
      {aboveCard && <div className={small ? 'mb-1' : 'mb-3'}>{aboveCard}</div>}

      {/* The post itself */}
      {children && <div>{children}</div>}

      {/* Footer & comments directly beneath the card */}
      <div className={hasBody || small ? 'mt-1.5' : 'mt-1'}>
        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-1">
            {user ? (
              <LikeButton postId={a.postId} className={`-ml-2 ${FOOTER_BTN}`} />
            ) : (
              <button
                type="button"
                onClick={() => openLogin()}
                className={`-ml-2 ${FOOTER_BTN} text-[var(--text-muted)] hover:text-[var(--text)]`}
              >
                <IoChevronUp className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={user ? toggleComments : () => openLogin()}
              className={`${FOOTER_BTN} ${
                showComments ? 'text-nonsprimary' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <IoChatbubbleOutline className="h-4 w-4" />
              <span className="min-w-[0.6rem] text-left tabular-nums">{commentCount > 0 ? commentCount : ''}</span>
            </button>
            {small && subject.action && <div className="ml-1 min-w-0">{subject.action}</div>}
          </div>

          {onShare && (
            <button
              type="button"
              onClick={onShare}
              title={shareCopied ? t('copied') : t('share')}
              aria-label={shareCopied ? t('copied') : t('share')}
              className={`-mr-2 ${FOOTER_BTN} ${
                shareCopied ? 'text-nonsprimary' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {shareCopied ? (
                <>
                  <IoCheckmark className="h-4 w-4" />
                  <span className="text-xs">{t('copied')}</span>
                </>
              ) : (
                <IoShareOutline className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {commentCount > 0 && (
          <CommentPreview postId={a.postId} commentCount={commentCount} onViewAll={toggleComments} collapsed={showComments} />
        )}

        {/* Grid-rows accordion trick: animates from 0fr to 1fr so the thread
            expands/collapses smoothly without knowing its content height. */}
        <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${showComments ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
          <div className={`overflow-hidden transition-opacity duration-200 ${showComments ? 'opacity-100 delay-100' : 'opacity-0'}`}>
            {commentsMounted && <CommentThread postId={a.postId} onCountChange={(n) => onCountChange?.(a.postId, n)} />}
          </div>
        </div>
      </div>
      </div>

      {confirmingDelete && (
        <ConfirmModal
          title={t('removeFromFeed')}
          message={t('removeFromFeedConfirm')}
          confirmText={deleting ? t('deleting') : t('delete')}
          cancelText={t('cancel')}
          variant="danger"
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}

      {modals}
    </article>
  )
}
