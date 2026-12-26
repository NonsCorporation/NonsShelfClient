import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '@/lib/router'
import type { Activity, ActivityType } from '@/services/activityService'
import type { MediaItem, ShelfStatus } from '@/types'
import { libraryService } from '@/services/libraryService'
import { useAuth } from '@/contexts/AuthContext'
import { useLoginModal } from '@/contexts/LoginModalContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { mediaPath } from '@/lib/paths'
import ShelfStatusBar from '@/components/media/ShelfStatusBar'
import CustomPagesHint from '@/components/ui/CustomPagesHint'
import FinishModal from '@/components/reading/FinishModal'
import { IoMdStar, IoMdStarHalf, IoMdStarOutline } from 'react-icons/io'
import { STATUS_COLOR } from '@/lib/shelf'
import TypeBadge from '@/components/badges/TypeBadge'
import ShareModal from '@/components/feed/ShareModal'
import ReviewContent from '@/components/review/ReviewContent'
import BookCover from '@/components/media/BookCover'
import PostCardShell from '@/components/feed/PostCardShell'
import EpisodeModal, { type EpisodeModalTarget } from '@/components/media/EpisodeModal'

const EPISODE_TAG_RE = /\bS(\d+)E(\d+)\b/gi

type ParsedEpisodeTag = { tag: string; season: number; number: number }

function parseEpisodeTags(text?: string): ParsedEpisodeTag[] {
  if (!text) return []
  const out: ParsedEpisodeTag[] = []
  const seen = new Set<string>()
  for (const m of text.matchAll(EPISODE_TAG_RE)) {
    const season = Number(m[1])
    const number = Number(m[2])
    const tag = `S${season}E${number}`
    if (!Number.isFinite(season) || !Number.isFinite(number) || number <= 0 || seen.has(tag)) continue
    seen.add(tag)
    out.push({ tag, season, number })
  }
  return out
}

// The shelf status a post's own event type unambiguously implies — used for
// the share card's status pill. 'added'/'rated'/'reviewed' don't reliably
// imply one (a rating can be left mid-read), so those show no status pill.
const SHARE_STATUS: Partial<Record<ActivityType, ShelfStatus>> = {
  started: 'active',
  progress: 'active',
  finished: 'done',
  dnf: 'dnf',
}

export const VERB_KEY: Record<ActivityType, string> = {
  rated: 'verbRated',
  finished: 'verbFinished',
  started: 'verbStarted',
  added: 'verbAdded',
  reviewed: 'verbReviewed',
  progress: 'verbProgress',
  dnf: 'verbDnf',
  // Challenge events are rendered by ChallengeActivityCard, not here; this
  // entry only satisfies the exhaustive Record type.
  challenge_joined: 'verbJoinedChallenge',
  // Rendered by BingoActivityCard; here for the same reason.
  bingo_finished: 'verbFinishedBingo',
  // Rendered by PostCard; here for the same reason.
  post: 'verbPosted',
}

/** Longest review, in characters, that still fits the small post layout. */
const COMPACT_REVIEW_MAX = 140

/** The shelf each kind of update puts a work on, for the colour beside its cover.
 *  A rating or review is taken to mean it was finished (reviews are coloured apart). */
const SHELF_OF: Partial<Record<Activity['type'], ShelfStatus>> = {
  added: 'wishlist',
  started: 'active',
  progress: 'active',
  finished: 'done',
  rated: 'done',
  reviewed: 'done',
  dnf: 'dnf',
}

/** Reviews get their own violet beside the cover, apart from the shelf colours. */
const REVIEWED_COLOR = '#a855f7'

// Five-star display from a 0–10 rating, with half-star steps (matches StarsSelector).
function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex text-nonsprimary" aria-label={`${rating / 2} / 5`}>
      {Array.from({ length: 5 }).map((_, i) => {
        const starValue = (i + 1) * 2
        const isFull = rating >= starValue
        const isHalf = rating === starValue - 1
        return isFull ? (
          <IoMdStar key={i} className="h-3.5 w-3.5" />
        ) : isHalf ? (
          <IoMdStarHalf key={i} className="h-3.5 w-3.5" />
        ) : (
          <IoMdStarOutline key={i} className="h-3.5 w-3.5 text-[var(--placeholder)]" />
        )
      })}
    </span>
  )
}

// Feed activity card: author header, optional rating + review commentary,
// a framed media attachment (compact for lightweight shelf actions, full with
// progress bar or rating for reading/review updates), and a unified footer.
export default function ActivityCard({
  a,
  commentCount = 0,
  myItem,
  onDeleted,
  onCountChange,
  onShelfChange,
  openComments: initialOpenComments,
}: {
  a: Activity
  commentCount?: number
  /** The viewer's own library entry for this media, if any — drives the
   *  "You" quick-action row so they can shelve/compare from the feed. */
  myItem?: MediaItem
  onDeleted?: (postId: number) => void
  /** Live count updates from the open thread, lifted to the parent so the badge
   *  reflects the batched count immediately (not only after opening comments). */
  onCountChange?: (postId: number, n: number) => void
  /** Persisted shelf change for this media — lifted so the parent feed updates
   *  its own library state (and the in-progress row). */
  onShelfChange?: (item: MediaItem) => void
  /** When true, the comment thread is expanded on mount (deep-link from notifications). */
  openComments?: boolean
}) {
  const { t } = useLanguage()
  const { user } = useAuth()
  // Signed-out visitors (public profiles) see cards read-only: shelving opens
  // the sign-in prompt instead of calling the API.
  const { openLogin } = useLoginModal()
  const [shareOpen, setShareOpen] = useState(false)
  const [finishOpen, setFinishOpen] = useState(false)
  const [episodeTarget, setEpisodeTarget] = useState<EpisodeModalTarget | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewClamped, setReviewClamped] = useState(false)
  const reviewRef = useRef<HTMLDivElement>(null)
  // The catalog's page count, fetched only when Share opens (Activity itself
  // doesn't carry it) — needed for the share card's progress bar.
  const [sharePages, setSharePages] = useState<number | undefined>(undefined)

  // The viewer's own shelf state for this media. When they haven't added it,
  // synthesize a minimal item from the activity so they can shelve it in place.
  const myStatus = myItem?.status ?? null
  const shelfItem: MediaItem = myItem ?? {
    id: String(a.mediaId),
    uuid: a.mediaUuid,
    type: a.mediaType,
    title: a.mediaTitle,
    author: a.mediaAuthor ?? '',
    coverUrl: a.coverUrl,
    year: a.mediaYear,
  }

  // What THIS POST shows — deliberately built from the activity's own snapshot
  // (rating/review/progress at post time), never from myItem/shelfItem, which
  // is the *viewer's* own separate shelf entry and would misrepresent someone
  // else's post.
  const shareItem: MediaItem = {
    id: String(a.mediaId),
    uuid: a.mediaUuid,
    type: a.mediaType,
    title: a.mediaTitle,
    author: a.mediaAuthor ?? '',
    coverUrl: a.coverUrl,
    year: a.mediaYear,
    pages: sharePages,
    // The activity's own timestamp is the only date this post carries — used
    // as the share card's finish date for 'finished' posts.
    finishedAt: a.type === 'finished' ? new Date(a.at * 1000).toISOString() : undefined,
  }
  const shareStatus = SHARE_STATUS[a.type] ?? null
  const shareCurrentPage = a.type === 'progress' ? (a.page ?? 0) : 0

  const openShare = async () => {
    setShareOpen(true)
    try {
      const full = await libraryService.getItem(String(a.mediaId))
      // Only the catalog's page count is used — full also carries the
      // *viewer's* own rating/review/status, which must not leak into this
      // post's share card.
      setSharePages(full?.pages)
    } catch {
      setSharePages(undefined)
    }
  }

  // Set the viewer's own shelf status from the feed. Optimistic, then persisted;
  // the resolved item (full catalog fields) replaces the optimistic one.
  const handleSetStatus = async (status: ShelfStatus) => {
    if (!user) { openLogin('shelf'); return }
    // "Finished" gets the full rate/review/dates flow (same as the "in
    // progress" row on Home), not an immediate silent status flip.
    if (status === 'done') {
      setFinishOpen(true)
      return
    }
    onShelfChange?.({ ...shelfItem, status })
    try {
      const updated = await libraryService.updateItem(shelfItem.id, { status })
      onShelfChange?.(updated)
    } catch {
      /* leave the optimistic value; a reload will reconcile */
    }
  }

  const shelf = SHELF_OF[a.type]
  const to = mediaPath({ type: a.mediaType, uuid: a.mediaUuid, id: String(a.mediaId) })
  const typeLabel = a.mediaType === 'book' ? t('book') : a.mediaType === 'series' ? t('series') : t('film')
  const showStars = typeof a.rating === 'number' && a.rating > 0
  const episodeTags = a.type === 'progress' && a.mediaType === 'series' ? parseEpisodeTags(a.text) : []
  const isEpisodeListOnly =
    episodeTags.length > 0 &&
    (a.text ?? '')
      .replace(EPISODE_TAG_RE, '')
      .replace(/[,;\s·]+/g, '')
      .trim().length === 0
  const hasReview = Boolean(a.text && a.text.trim().length > 0 && !isEpisodeListOnly)

  useEffect(() => {
    if (!hasReview || reviewOpen) {
      setReviewClamped(false)
      return
    }
    const el = reviewRef.current?.querySelector('.review-content') as HTMLElement | null
    if (!el) return
    const check = () => setReviewClamped(el.scrollHeight > el.clientHeight + 2)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [a.text, hasReview, reviewOpen])

  // Progress details for `progress` posts: page count + percentage bar.
  const pageLabel: ReactNode =
    a.type === 'progress' && a.page ? (
      <span>
        {t('pageN', { page: a.page })}
        {a.totalPages ? (
          <>
            {' / '}
            {a.pagesCustom ? (
              <CustomPagesHint label={t('customPagesHintOther')}>{a.totalPages}</CustomPagesHint>
            ) : (
              a.totalPages
            )}
          </>
        ) : null}
      </span>
    ) : null

  const progressPct =
    a.type === 'progress'
      ? (a.progressPct ??
        (a.page && a.totalPages && a.totalPages > 0
          ? Math.min(100, Math.round((a.page / a.totalPages) * 100))
          : undefined))
      : undefined

  const showProgressBlock = a.type === 'progress' && (pageLabel !== null || progressPct !== undefined)

  // A rating, a finish or a line or two of review gets the small layout; only a
  // longer review needs the room of the full one.
  const reviewLength = hasReview ? a.text!.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length : 0
  const compact = reviewLength <= COMPACT_REVIEW_MAX
  const shelfAction = (
    <ShelfStatusBar item={shelfItem} currentStatus={myStatus} onStatusChange={handleSetStatus} variant="button" />
  )
  const authorLink = (className: string) =>
    a.mediaAuthor &&
    (a.makerUuid ? (
      <Link to={`/p/${a.makerUuid}`} className={`${className} hover:text-nonsprimary hover:underline`}>
        {a.mediaAuthor}
      </Link>
    ) : (
      <span className={className}>{a.mediaAuthor}</span>
    ))

  return (
    <PostCardShell
      a={a}
      commentCount={commentCount}
      openComments={initialOpenComments}
      onDeleted={onDeleted}
      onCountChange={onCountChange}
      onShare={openShare}
      headerContent={
        // The author's rating reads with the verb, in the same place on every post.
        // One unit, so a long name wraps them together instead of splitting them.
        <span className="inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap">
          <span className="text-[var(--text-muted)]">{t(VERB_KEY[a.type])}</span>
          {showStars && <Stars rating={a.rating!} />}
        </span>
      }
      subject={{
        cover: (
          <Link to={to} className="relative ml-[9px] block aspect-[2/3]">
            {shelf && (
              <span aria-hidden className="absolute inset-y-0 -left-[9px] w-[3px] rounded-full" style={{ backgroundColor: a.type === 'reviewed' ? REVIEWED_COLOR : STATUS_COLOR[shelf] }} />
            )}
            <BookCover
              url={a.coverUrl}
              title={a.mediaTitle}
              author={a.mediaAuthor}
              alt={a.mediaTitle}
              className="h-full w-full rounded-[4px] object-cover shadow-[var(--cover-shadow)]"
            />
            <TypeBadge type={a.mediaType} position="top-0.5 right-0.5" size="h-4 w-4" iconSize="h-2 w-2" />
          </Link>
        ),
        info: compact ? (
          <p className="truncate text-[13px] text-[var(--text-muted)]">
            <Link to={to} className="font-semibold text-nonsprimary hover:underline">
              {a.mediaTitle}
            </Link>
            {a.mediaAuthor && ' · '}
            {authorLink('text-[var(--text-muted)]')}
          </p>
        ) : (
          <div className="flex flex-col items-start gap-1.5">
            <div className="w-full min-w-0">
              <Link to={to} className="block truncate text-base font-bold leading-snug text-[var(--text)] hover:text-nonsprimary sm:text-[17px]">
                {a.mediaTitle}
              </Link>
              <p className="truncate text-sm text-[var(--text-muted)]">
                {authorLink('text-[var(--text)]')}
                {a.mediaAuthor && ' · '}
                {typeLabel}
                {a.mediaYear ? ` · ${a.mediaYear}` : ''}
              </p>
            </div>
            <div className="max-w-full">{shelfAction}</div>
          </div>
        ),
        action: shelfAction,
      }}
      compact={compact}
      aboveCard={
        isEpisodeListOnly ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {episodeTags.map((ep) => (
              <button
                key={ep.tag}
                type="button"
                onClick={() =>
                  setEpisodeTarget({
                    kind: 'number',
                    mediaKey: a.mediaUuid || a.mediaId,
                    season: ep.season,
                    number: ep.number,
                    fallbackSeriesTitle: a.mediaTitle,
                  })
                }
                className="inline-flex items-center rounded-md bg-[var(--primary-soft)] px-2 py-0.5 text-xs font-semibold tabular-nums text-nonsprimary transition-colors hover:bg-nonsprimary hover:text-white"
              >
                {ep.tag}
              </button>
            ))}
          </div>
        ) : hasReview ? (
          <div ref={reviewRef}>
            <ReviewContent
              content={a.text!}
              className={`text-[15px] leading-6 text-[var(--text)] ${reviewOpen ? '' : 'line-clamp-6'}`}
            />
            {!reviewOpen && reviewClamped && (
              <button
                type="button"
                onClick={() => setReviewOpen(true)}
                className="mt-1 text-sm font-medium text-nonsprimary hover:underline"
              >
                {t('showMore')}
              </button>
            )}
          </div>
        ) : undefined
      }
      modals={
        <>
          <EpisodeModal target={episodeTarget} onClose={() => setEpisodeTarget(null)} />
          <ShareModal
            isOpen={shareOpen}
            item={shareItem}
            coverUrl={a.coverUrl}
            title={a.mediaTitle}
            author={a.mediaAuthor}
            totalPages={sharePages}
            rating={a.rating ?? null}
            review={a.text ?? ''}
            status={shareStatus}
            currentPage={shareCurrentPage}
            onClose={() => setShareOpen(false)}
          />
          <FinishModal
            isOpen={finishOpen}
            item={shelfItem}
            onClose={() => setFinishOpen(false)}
            onFinished={() => {
              setFinishOpen(false)
              onShelfChange?.({ ...shelfItem, status: 'done' })
              libraryService.getItem(shelfItem.id).then((full) => full && onShelfChange?.(full)).catch(() => {})
            }}
          />
        </>
      }
    >
      {/* The author's own update, when there's something to show */}
      {showProgressBlock ? (
        <div className="max-w-xs">
          {pageLabel && <p className="mb-1 text-xs text-[var(--text-muted)]">{pageLabel}</p>}
          {progressPct !== undefined && (
            <div className="flex items-center gap-2">
              <div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface-active)]">
                <div
                  className="h-full rounded-full bg-nonsprimary transition-all"
                  style={{ width: `${Math.min(100, Math.max(2, progressPct))}%` }}
                />
              </div>
              <span className="text-xs tabular-nums text-[var(--text-muted)]">{progressPct}%</span>
            </div>
          )}
        </div>
      ) : null}
    </PostCardShell>
  )
}
