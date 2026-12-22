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
  'inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2 py-1 font-medium transition-colors hover:bg-[var(--surface-hover)]'

// Shared chrome for all feed post cards (media, challenge, bingo):
// reaction banner, author header, unified footer (like · comment · share),
// top-comment preview, animated comment thread, and delete confirmation.
export default function PostCardShell({
  a,
  headerContent,
  aboveCard,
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

  return (
    <article className="border-b border-[var(--border-subtle)] pb-5">
      {/* Floating author row on the page canvas, above the post card */}
      <div className="mb-2 px-0.5">
        {showReactionBanner && <ReactionBanner payload={a.userReactionPayload!} />}

        <div className="flex items-center gap-3">
          {a.official ? (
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
            <UserHoverCard username={a.user.handle}>
              <Link
                to={profileTo}
                className="flex-shrink-0 overflow-hidden rounded-full"
                style={{ width: 40, height: 40 }}
                title={a.user.name}
              >
                {a.user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.user.avatarUrl} alt={a.user.name} loading="lazy" className="h-10 w-10 rounded-full object-cover" />
                ) : (
                  <BoringAvatar size={40} name={`user-${a.userId}`} />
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
                className="flex-shrink-0"
                items={menuItems}
              />
            )}
          </div>
        </div>
      </div>

      {/* Optional commentary floating between author and attachment card */}
      {aboveCard && <div className="mb-2.5 px-0.5 sm:pl-[54px]">{aboveCard}</div>}

      {/* The post itself, in line with the author's name */}
      <div className="px-0.5 sm:pl-[54px]">
        {children}
      </div>

      {/* Footer & comments directly beneath the card */}
      <div className="mt-2 px-0.5 sm:pl-[54px]">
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
