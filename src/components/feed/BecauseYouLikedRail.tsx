'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@/lib/router'
import { IoChevronBack, IoChevronForward } from 'react-icons/io5'
import { recommendationService } from '@/services/recommendationService'
import { mediaPath } from '@/lib/paths'
import { useLanguage } from '@/contexts/LanguageContext'
import BookCover from '@/components/media/BookCover'
import TypeBadge from '@/components/badges/TypeBadge'
import type { MediaItem, RecommendationItem } from '@/types'

// Deterministic 32-bit mix so each hour jumps pseudo-randomly across the user's
// 4–5★ items while staying stable across re-renders within the same hour.
function hashHour(userId: number, hourBucket: number): number {
  let h = (userId * 2654435761) ^ (hourBucket * 2246822519)
  h = Math.imul(h ^ (h >>> 16), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489917)
  return (h ^ (h >>> 16)) >>> 0
}

export default function BecauseYouLikedRail({
  library,
  userId,
}: {
  library: MediaItem[]
  userId?: number
}) {
  const { t, language } = useLanguage()
  const [recs, setRecs] = useState<RecommendationItem[]>([])
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(false)
  const trackRef = useRef<HTMLDivElement>(null)

  // Pick one 4–5★ item (rating >= 8 out of 10) deterministically for the current hour.
  // The hour the pick rotates on, fixed for this mount (reading the clock in render is impure).
  const [hourBucket] = useState(() => Math.floor(Date.now() / 3_600_000))
  const seed = useMemo(() => {
    const candidates = library
      .filter((it) => typeof it.rating === 'number' && it.rating >= 8)
      .sort((a, b) => Number(a.id) - Number(b.id))
    if (candidates.length === 0) return null
    const idx = hashHour(userId ?? 0, hourBucket) % candidates.length
    return candidates[idx]
  }, [library, userId, hourBucket])

  const shelfIds = useMemo(() => new Set(library.map((it) => String(it.id))), [library])

  const syncScrollButtons = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    setCanPrev(el.scrollLeft > 4)
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])

  useEffect(() => {
    if (!seed) {
      setRecs([])
      return
    }
    let cancelled = false
    recommendationService
      .getRecommendations(seed.id, { locale: language })
      .then((res) => {
        if (cancelled) return
        const pool = res.system.length > 0 ? res.system : res.ai
        const unseen = pool.filter((r) => !shelfIds.has(String(r.media.id)))
        setRecs((unseen.length >= 3 ? unseen : pool).slice(0, 5))
      })
      .catch(() => {
        if (!cancelled) setRecs([])
      })
    return () => {
      cancelled = true
    }
  }, [seed, language, shelfIds])

  useEffect(() => {
    if (trackRef.current) trackRef.current.scrollLeft = 0
    const id = requestAnimationFrame(syncScrollButtons)
    return () => cancelAnimationFrame(id)
  }, [recs, syncScrollButtons])

  if (!seed || recs.length === 0) return null

  const scrollBy = (dir: -1 | 1) => {
    const el = trackRef.current
    if (!el) return
    el.scrollBy({ left: dir * 212, behavior: 'smooth' })
  }

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link to={mediaPath(seed)} className="group flex min-w-0 items-center gap-2.5" title={seed.title}>
          <div className="relative aspect-[2/3] w-6 flex-shrink-0 overflow-hidden rounded bg-[var(--container-2)]">
            <BookCover
              url={seed.coverUrl}
              title={seed.title}
              author={seed.author || seed.director}
              alt={seed.title}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] leading-tight text-[var(--text-muted)]">{t('becauseYouLiked')}</p>
            <p className="truncate text-sm font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-nonsprimary">
              {seed.title}
            </p>
          </div>
        </Link>

        {recs.length > 2 && (
          <div className="flex flex-shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              disabled={!canPrev}
              aria-label="Previous recommendations"
              className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <IoChevronBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scrollBy(1)}
              disabled={!canNext}
              aria-label="Next recommendations"
              className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <IoChevronForward className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div
        ref={trackRef}
        onScroll={syncScrollButtons}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto px-4"
      >
        {recs.map((rec) => {
          const m = rec.media
          const creator = m.author || m.director
          return (
            <Link
              key={m.id}
              to={mediaPath({ id: String(m.id), uuid: m.uuid, type: m.type })}
              className="group w-[96px] flex-shrink-0 snap-start"
              title={rec.reason ? `${m.title} — ${rec.reason}` : m.title}
            >
              <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[5px] bg-[var(--container-2)]">
                <BookCover
                  url={m.cover_url}
                  title={m.title}
                  author={creator}
                  alt={m.title}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <TypeBadge type={m.type} position="top-1 right-1" size="h-4 w-4" iconSize="h-2.5 w-2.5" />
              </div>
              <p className="mt-1.5 truncate text-xs font-medium text-[var(--text)] transition-colors group-hover:text-nonsprimary">
                {m.title}
              </p>
              {(m.year || creator) && (
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {m.year || creator}
                </p>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
