'use client'

import { useEffect, useMemo, useState } from 'react'
import { Link } from '@/lib/router'
import { recommendationService } from '@/services/recommendationService'
import { mediaPath } from '@/lib/paths'
import { useLanguage } from '@/contexts/LanguageContext'
import SideList from '@/components/feed/SideList'
import type { MediaItem, RecommendationItem } from '@/types'

// Deterministic 32-bit mix so each hour jumps pseudo-randomly across the user's
// 4–5★ items while staying stable across re-renders within the same hour.
function hashHour(userId: number, hourBucket: number): number {
  let h = (userId * 2654435761) ^ (hourBucket * 2246822519)
  h = Math.imul(h ^ (h >>> 16), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489917)
  return (h ^ (h >>> 16)) >>> 0
}

const VISIBLE_COUNT = 3

export default function BecauseYouLikedRail({
  library,
  userId,
}: {
  library: MediaItem[]
  userId?: number
}) {
  const { t, language } = useLanguage()
  const [recs, setRecs] = useState<RecommendationItem[]>([])
  const [showAll, setShowAll] = useState(false)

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

  if (!seed || recs.length === 0) return null

  const visible = showAll ? recs : recs.slice(0, VISIBLE_COUNT)

  return (
    <SideList
      title={
        <>
          {t('becauseYouLiked')}
          <Link to={mediaPath(seed)} className="mt-0.5 block truncate text-nonsprimary hover:underline" title={seed.title}>
            {seed.title}
          </Link>
        </>
      }
      items={visible.map(({ media: m }) => ({
        key: m.id,
        to: mediaPath({ id: String(m.id), uuid: m.uuid, type: m.type }),
        title: m.title,
        coverUrl: m.cover_url,
        author: m.author || m.director,
        sub: [m.author || m.director, m.year].filter(Boolean).join(' · '),
      }))}
      footer={
        recs.length > VISIBLE_COUNT && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs font-medium text-[var(--text-muted)] hover:text-nonsprimary">
            {showAll ? t('showLess') : t('showAll')}
          </button>
        )
      }
    />
  )
}
