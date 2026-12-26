import type { ReactNode } from 'react'
import { Link } from '@/lib/router'
import BookCover from '@/components/media/BookCover'
import TypeBadge from '@/components/badges/TypeBadge'
import { mediaPath } from '@/lib/paths'
import type { MediaType } from '@/types'

/** Longest text, in characters, that still fits the small post layout. */
const SHORT_TEXT_MAX = 140

export const isShortText = (html?: string | null) =>
  (html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length <= SHORT_TEXT_MAX

/**
 * The work a post is about, shown outside its speech bubble: what PostCardShell
 * takes as `subject`. With little to say (`compact`) the work is a single line.
 */
export function workSubject({
  work,
  details,
  barColor,
  compact,
  action,
}: {
  work: {
    type: MediaType
    uuid?: string
    id: string
    title: string
    coverUrl?: string
    author?: string
    makerUuid?: string
  }
  /** Type and year, after the author in the large layout. */
  details: string
  /** Colour of the line beside the cover; none when the post isn't about a shelf. */
  barColor?: string
  compact: boolean
  action?: ReactNode
}) {
  const to = mediaPath({ type: work.type, uuid: work.uuid, id: work.id })
  const authorLink = (className: string) =>
    work.author &&
    (work.makerUuid ? (
      <Link to={`/p/${work.makerUuid}`} className={`${className} hover:text-nonsprimary hover:underline`}>
        {work.author}
      </Link>
    ) : (
      <span className={className}>{work.author}</span>
    ))

  return {
    cover: (
      <Link to={to} className="relative ml-[9px] block aspect-[2/3]">
        {barColor && (
          <span aria-hidden className="absolute inset-y-0 -left-[9px] w-[3px] rounded-full" style={{ backgroundColor: barColor }} />
        )}
        <BookCover
          url={work.coverUrl}
          title={work.title}
          author={work.author}
          alt={work.title}
          className="h-full w-full rounded-[4px] object-cover shadow-[var(--cover-shadow)]"
        />
        <TypeBadge type={work.type} position="top-0.5 right-0.5" size="h-4 w-4" iconSize="h-2 w-2" />
      </Link>
    ),
    info: compact ? (
      <p className="truncate text-[13px] text-[var(--text-muted)]">
        <Link to={to} className="font-semibold text-nonsprimary hover:underline">
          {work.title}
        </Link>
        {work.author && ' · '}
        {authorLink('text-[var(--text-muted)]')}
      </p>
    ) : (
      <div className="flex flex-col items-start gap-1.5">
        <div className="w-full min-w-0">
          <Link to={to} className="block truncate text-base font-bold leading-snug text-[var(--text)] hover:text-nonsprimary sm:text-[17px]">
            {work.title}
          </Link>
          <p className="truncate text-sm text-[var(--text-muted)]">
            {authorLink('text-[var(--text)]')}
            {work.author && details && ' · '}
            {details}
          </p>
        </div>
        {action && <div className="max-w-full">{action}</div>}
      </div>
    ),
    action,
  }
}
