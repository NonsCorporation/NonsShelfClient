'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  IoChevronBack,
  IoChevronForward,
  IoClose,
  IoOptionsOutline,
  IoRefreshOutline,
  IoSparklesOutline,
} from 'react-icons/io5'
import { Link } from '@/lib/router'
import { mediaPath } from '@/lib/paths'
import {
  recommendationService,
  type MediaRecommendations,
  type WalrusKnob,
} from '@/services/recommendationService'
import { useLanguage } from '@/contexts/LanguageContext'
import TypeBadge from '@/components/badges/TypeBadge'
import type { RecommendationItem } from '@/types'

function splitKnobLabel(k: WalrusKnob): { title?: string; low: string; high: string } {
  if (k.low || k.high) return { title: k.label, low: k.low || '', high: k.high || '' }
  const parts = k.label.split('<->')
  if (parts.length === 2) return { low: parts[0].trim(), high: parts[1].trim() }
  return { title: k.label, low: String(k.min), high: String(k.max) }
}

// Read-only "You might also like" (AI) + tunable "More like this · WALRUS"
// rails on a book/film/series page.
export default function RecommendationsPanel({
  mediaId,
  initialData = null,
}: {
  mediaId: string
  /** Server-rendered lists: shown at once (and in the HTML for crawlers) until the live fetch lands. */
  initialData?: MediaRecommendations | null
}) {
  const { t, language } = useLanguage()
  const [data, setData] = useState<MediaRecommendations | null>(initialData)
  const [knobs, setKnobs] = useState<WalrusKnob[]>([])
  const [knobValues, setKnobValues] = useState<Record<string, number>>({})
  const [tuneOpen, setTuneOpen] = useState(false)
  const [tuning, setTuning] = useState(false)
  const [explainItem, setExplainItem] = useState<RecommendationItem | null>(null)
  const [explainData, setExplainData] = useState<Record<string, unknown> | null>(null)
  const [explainLoading, setExplainLoading] = useState(false)
  const initializedForRef = useRef<string>('')

  // Reset tuning state when navigating to a different media item (not on first
  // mount, which would throw away the server-rendered lists).
  const seenMediaRef = useRef(mediaId)
  useEffect(() => {
    if (seenMediaRef.current === mediaId) return
    seenMediaRef.current = mediaId
    setData(null)
    setKnobs([])
    setKnobValues({})
    setTuneOpen(false)
    initializedForRef.current = ''
  }, [mediaId])

  useEffect(() => {
    let cancelled = false
    const isRetune = initializedForRef.current === mediaId
    const delay = isRetune ? 220 : 0
    const timer = setTimeout(() => {
      if (isRetune) setTuning(true)
      recommendationService
        .getRecommendations(mediaId, {
          knobs: Object.keys(knobValues).length > 0 ? knobValues : undefined,
          locale: language,
        })
        .then((r) => {
          if (cancelled) return
          initializedForRef.current = mediaId
          setData(r)
          if (r.system_knobs && r.system_knobs.length > 0) setKnobs(r.system_knobs)
          if (r.system_applied_knobs && Object.keys(knobValues).length === 0) {
            setKnobValues(r.system_applied_knobs)
          }
        })
        .finally(() => {
          if (!cancelled) setTuning(false)
        })
    }, delay)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaId, JSON.stringify(knobValues), language])

  useEffect(() => {
    if (!explainItem) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExplainItem(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [explainItem])

  const openExplain = async (item: RecommendationItem) => {
    setExplainItem(item)
    setExplainData(null)
    const recId = data?.system_rec_id
    if (!recId) return
    setExplainLoading(true)
    try {
      const res = await recommendationService.explain(recId, item.media.id)
      setExplainData(res)
    } finally {
      setExplainLoading(false)
    }
  }

  const resetKnobs = () => {
    const defaults: Record<string, number> = {}
    for (const k of knobs) defaults[k.id] = k.default
    setKnobValues(defaults)
  }

  if (data && data.ai.length === 0 && data.system.length === 0) return null

  return (
    <section className="flex flex-col gap-6">
      {data === null ? (
        <RecommendationsSkeleton />
      ) : (
        <>
          {data.ai.length > 0 && (
            <RecommendationRail
              label={t('recommendationsAI') || 'You might also like'}
              items={data.ai}
            />
          )}

          {data.system.length > 0 && (
            <RecommendationRail
              label={t('recommendationsSystem') || 'More like this'}
              badge="WALRUS"
              items={data.system}
              loading={tuning}
              onExplain={data.system_rec_id ? (it) => void openExplain(it) : undefined}
              headerRight={
                knobs.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setTuneOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                      tuneOpen
                        ? 'border-nonsprimary/50 bg-[var(--primary-soft)] text-nonsprimary'
                        : 'border-[var(--border-subtle)] bg-[var(--container)] text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <IoOptionsOutline className="h-3.5 w-3.5" />
                    <span>{t('tuneRecommendations')}</span>
                  </button>
                ) : undefined
              }
              aboveRail={
                tuneOpen && knobs.length > 0 ? (
                  <div className="mb-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] p-3.5">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {t('tuneRecommendations')} · WALRUS
                      </span>
                      <button
                        type="button"
                        onClick={resetKnobs}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <IoRefreshOutline className="h-3 w-3" />
                        <span>{t('reset')}</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                      {knobs.map((k) => {
                        const { title, low, high } = splitKnobLabel(k)
                        const val = knobValues[k.id] ?? k.default ?? (k.min + k.max) / 2
                        return (
                          <div key={k.id} className="space-y-1">
                            {title && <p className="text-xs font-medium text-[var(--text)]">{title}</p>}
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                              <span className="truncate">{low}</span>
                              <span className="truncate text-right">{high}</span>
                            </div>
                            <input
                              type="range"
                              min={k.min}
                              max={k.max}
                              step={(k.max - k.min) / 20 || 0.05}
                              value={val}
                              onChange={(e) => {
                                const next = parseFloat(e.target.value)
                                setKnobValues((prev) => ({ ...prev, [k.id]: next }))
                              }}
                              className="h-1.5 w-full cursor-pointer accent-nonsprimary"
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ) : undefined
              }
            />
          )}
        </>
      )}

      {explainItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            onClick={() => setExplainItem(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-nonsprimary">
                    {t('whyThis')} · WALRUS
                  </p>
                  <h3 className="mt-0.5 truncate text-base font-bold text-[var(--text)]">
                    {explainItem.media.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setExplainItem(null)}
                  aria-label={t('close')}
                  className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                >
                  <IoClose className="h-5 w-5" />
                </button>
              </div>

              {explainItem.reason && (
                <p className="mt-3 rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-xs font-medium leading-relaxed text-nonsprimary">
                  {explainItem.reason}
                </p>
              )}

              <div className="mt-3.5 text-xs text-[var(--text-muted)]">
                {explainLoading ? (
                  <p className="py-3 text-center">{t('loading')}</p>
                ) : explainData && Array.isArray(explainData.breakdown) ? (
                  <div className="space-y-2">
                    {(
                      explainData.breakdown as {
                        signal?: string
                        value?: number
                        because?: string
                      }[]
                    )
                      .filter((b) => (b.value ?? 0) > 0 || b.because)
                      .map((sig, i) => {
                        const total =
                          typeof explainData.score === 'number' && explainData.score > 0
                            ? explainData.score
                            : 1
                        const pct = Math.min(100, Math.max(4, Math.round(((sig.value ?? 0) / total) * 100)))
                        return (
                          <div key={sig.signal || i} className="rounded-xl bg-[var(--surface)] px-3 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold capitalize text-[var(--text)]">
                                {(sig.signal || '').replace(/_/g, ' ')}
                              </span>
                              {typeof sig.value === 'number' && (
                                <span className="tabular-nums text-[11px] font-medium text-nonsprimary">
                                  +{sig.value.toFixed(2)}
                                </span>
                              )}
                            </div>
                            {sig.because && (
                              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{sig.because}</p>
                            )}
                            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--container-2)]">
                              <div className="h-full rounded-full bg-nonsprimary" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        )
                      })}
                  </div>
                ) : null}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  )
}

// A titled, horizontally-scrolling rail with desktop chevron controls — same
// slider pattern as the book page's editions carousel.
function RecommendationRail({
  label,
  badge,
  items,
  loading,
  headerRight,
  aboveRail,
  onExplain,
}: {
  label: string
  badge?: string
  items: RecommendationItem[]
  loading?: boolean
  headerRight?: React.ReactNode
  aboveRail?: React.ReactNode
  onExplain?: (item: RecommendationItem) => void
}) {
  const railRef = useRef<HTMLDivElement>(null)
  const scroll = (dir: number) => railRef.current?.scrollBy({ left: dir * 340, behavior: 'smooth' })
  const showArrows = items.length > 4

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IoSparklesOutline className="h-4 w-4 text-[var(--text-muted)]" />
          <h3 className="text-[10px] uppercase tracking-widest text-[var(--text-muted)]">{label}</h3>
          {badge && (
            <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-nonsprimary">
              {badge}
            </span>
          )}
        </div>
        {headerRight}
      </div>

      {aboveRail}

      <div className="relative">
        {showArrows && (
          <>
            <button
              type="button"
              aria-label="Scroll left"
              onClick={() => scroll(-1)}
              className="absolute -left-3 top-[38%] z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--container)] text-[var(--text)] shadow-md transition-colors hover:bg-[var(--surface-hover)] sm:flex"
            >
              <IoChevronBack className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Scroll right"
              onClick={() => scroll(1)}
              className="absolute -right-3 top-[38%] z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--container)] text-[var(--text)] shadow-md transition-colors hover:bg-[var(--surface-hover)] sm:flex"
            >
              <IoChevronForward className="h-5 w-5" />
            </button>
          </>
        )}
        <div
          ref={railRef}
          className={`no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1 transition-opacity ${
            loading ? 'opacity-60' : 'opacity-100'
          }`}
        >
          {items.map((item) => (
            <RecommendationCard key={item.media.id} item={item} onExplain={onExplain} />
          ))}
        </div>
      </div>
    </div>
  )
}

function RecommendationCard({
  item,
  onExplain,
}: {
  item: RecommendationItem
  onExplain?: (item: RecommendationItem) => void
}) {
  const m = item.media
  const to = mediaPath({ type: m.type, uuid: m.uuid, id: String(m.id) })
  return (
    <div className="flex w-28 flex-shrink-0 flex-col">
      <Link to={to} className="group block" title={item.reason || m.title}>
        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--container-2)] transition-transform group-hover:-translate-y-0.5">
          {m.cover_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.cover_url} alt="" loading="lazy" className="h-full w-full object-cover" />
          )}
          <TypeBadge type={m.type} position="top-1.5 right-1.5" size="h-6 w-6" iconSize="h-3 w-3" />
        </div>
        <p className="mt-1 truncate text-xs font-medium text-[var(--text)] group-hover:text-nonsprimary">
          {m.title}
        </p>
        <p className="truncate text-[11px] text-[var(--text-muted)]">
          {[m.author || m.director, m.year || undefined].filter(Boolean).join(' · ') || ' '}
        </p>
      </Link>
      {item.reason && onExplain && (
        <button
          type="button"
          onClick={() => onExplain(item)}
          className="mt-0.5 line-clamp-1 text-left text-[10px] font-medium text-nonsprimary/90 hover:underline"
          title={item.reason}
        >
          {item.reason}
        </button>
      )}
    </div>
  )
}

function RecommendationsSkeleton() {
  return (
    <div>
      <div className="mb-2 h-3 w-40 animate-pulse rounded bg-[var(--container-2)]" />
      <div className="flex gap-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="w-28 flex-shrink-0">
            <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-[var(--container-2)]" />
          </div>
        ))}
      </div>
    </div>
  )
}
