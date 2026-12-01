import { Link } from '@/lib/router'
import type { Activity } from '@/services/activityService'
import { useLanguage } from '@/contexts/LanguageContext'
import { IoRibbonOutline } from 'react-icons/io5'
import PostCardShell from '@/components/feed/PostCardShell'

// A feed card for a "joined a challenge" event: "<Name> joined" over
// a compact challenge tile, sharing the same chrome and footer as ActivityCard.
export default function ChallengeActivityCard({
  a,
  commentCount = 0,
  onDeleted,
  onCountChange,
  openComments: initialOpenComments,
}: {
  a: Activity
  commentCount?: number
  onDeleted?: (postId: number) => void
  onCountChange?: (postId: number, n: number) => void
  openComments?: boolean
}) {
  const { t } = useLanguage()

  const ch = a.challenge
  if (!ch) return null

  const title = ch.official && ch.period === 'yearly' ? t('readingGoalTitle', { year: ch.year }) : ch.title
  const to = `/challenge/${ch.uuid}`
  // The joiner's numeric goal ("Goal · 10 books"), labelled by what's counted.
  const goalKey =
    ch.mediaType === 'movie' ? 'feedGoalFilms' : ch.mediaType === 'series' ? 'feedGoalSeries' : 'feedGoalBooks'
  const goalText = ch.goal ? t(goalKey, { count: ch.goal }) : ''

  return (
    <PostCardShell
      a={a}
      commentCount={commentCount}
      openComments={initialOpenComments}
      onDeleted={onDeleted}
      onCountChange={onCountChange}
      headerContent={<span className="flex-shrink-0 text-[var(--text-muted)]">{t('verbJoinedChallenge')}</span>}
    >
      {/* body: flat inside the single post card */}
      <Link to={to} className="group flex items-center gap-3">
        <div className="flex aspect-[2/3] w-12 flex-shrink-0 items-center justify-center rounded-md bg-[var(--primary-soft)]">
          <IoRibbonOutline className="h-5 w-5 text-nonsprimary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-[var(--text)] transition-colors group-hover:text-nonsprimary">{title}</p>
          <p className="mt-0.5 text-xs uppercase tracking-wide text-[var(--text-muted)]">
            {ch.official ? t('challengeOfficialBadge') : t('challenges')}
          </p>
          {goalText && (
            <span className="mt-1.5 inline-flex items-center rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-xs font-semibold text-nonsprimary">
              {goalText}
            </span>
          )}
        </div>
      </Link>
    </PostCardShell>
  )
}
