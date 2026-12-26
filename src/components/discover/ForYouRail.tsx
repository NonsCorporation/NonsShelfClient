'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from '@/lib/router'
import {
  recommendationService,
  type WalrusForYouItem,
  type WalrusKnob,
  type WalrusPreset,
} from '@/services/recommendationService'
import type { MediaType } from '@/types'
import { mediaPath } from '@/lib/paths'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import InfoTooltip from '@/components/ui/InfoTooltip'
import BookCover from '@/components/media/BookCover'
import TypeBadge from '@/components/badges/TypeBadge'
import { IoClose, IoOptionsOutline, IoRefreshOutline, IoSparklesOutline } from 'react-icons/io5'

function splitKnobLabel(k: WalrusKnob): { title?: string; low: string; high: string } {
  if (k.low || k.high) return { title: k.label, low: k.low || '', high: k.high || '' }
  const parts = k.label.split('<->')
  if (parts.length === 2) {
    return { low: parts[0].trim(), high: parts[1].trim() }
  }
  return { title: k.label, low: String(k.min), high: String(k.max) }
}

function formatPresetName(id: string): string {
  return id
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

// Personalized "For You" recommendation rail powered by WALRUS.
// Renders nothing when signed out or when WALRUS_URL is not configured.
export default function ForYouRail() {
  const { isAuthenticated } = useAuth()
  const { t, language } = useLanguage()

  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(false)
  const [recId, setRecId] = useState<string>('')
  const [items, setItems] = useState<WalrusForYouItem[]>([])
  const [knobs, setKnobs] = useState<WalrusKnob[]>([])
  const [presets, setPresets] = useState<WalrusPreset[]>([])
  const [mediaType, setMediaType] = useState<'' | MediaType>('')
  const [preset, setPreset] = useState<string>('')
  const [knobValues, setKnobValues] = useState<Record<string, number>>({})
  const [tuneOpen, setTuneOpen] = useState(false)

  // Explain modal state
  const [explainItem, setExplainItem] = useState<WalrusForYouItem | null>(null)
  const [explainData, setExplainData] = useState<Record<string, unknown> | null>(null)
  const [explainLoading, setExplainLoading] = useState(false)

  const initializedRef = useRef(false)

  useEffect(() => {
    if (!isAuthenticated) {
      setEnabled(false)
      setItems([])
      return
    }
    let cancelled = false
    const delay = initializedRef.current ? 220 : 0
    const timer = setTimeout(() => {
      setLoading(true)
      recommendationService
        .getForYou({
          limit: 16,
          type: mediaType,
          preset: preset || undefined,
          knobs: Object.keys(knobValues).length > 0 ? knobValues : undefined,
          locale: language,
        })
        .then((res) => {
          if (cancelled) return
          initializedRef.current = true
          setEnabled(res.enabled)
          setRecId(res.rec_id ?? '')
          setItems(res.items)
          if (res.knobs && res.knobs.length > 0) setKnobs(res.knobs)
          if (res.presets && res.presets.length > 0) setPresets(res.presets)
          if (res.applied_knobs && Object.keys(knobValues).length === 0) {
            setKnobValues(res.applied_knobs)
          }
        })
        .catch(() => {
          if (!cancelled) setEnabled(false)
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, delay)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, mediaType, preset, JSON.stringify(knobValues), language])

  // Close Explain modal on Escape
  useEffect(() => {
    if (!explainItem) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExplainItem(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [explainItem])

  const openExplain = async (item: WalrusForYouItem) => {
    setExplainItem(item)
    setExplainData(null)
    if (!recId) return
    setExplainLoading(true)
    try {
      const data = await recommendationService.explain(recId, item.media.id)
      setExplainData(data)
    } finally {
      setExplainLoading(false)
    }
  }

  const applyPreset = (p: WalrusPreset) => {
    setPreset(p.id)
    setKnobValues({ ...p.knobs })
  }

  const resetKnobs = () => {
    setPreset('')
    const defaults: Record<string, number> = {}
    for (const k of knobs) defaults[k.id] = k.default
    setKnobValues(defaults)
  }

  if (!isAuthenticated || (!enabled && !loading) || (enabled && items.length === 0 && !loading && !mediaType)) {
    return null
  }
  if (!enabled) return null

  const typeTabs: { id: '' | MediaType; label: string }[] = [
    { id: '', label: t('all') },
    { id: 'book', label: t('books') },
    { id: 'movie', label: t('films') },
    { id: 'series', label: t('series') },
  ]

  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--container)] p-4">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IoSparklesOutline className="h-4 w-4 text-nonsprimary" />
          <h2 className="text-base font-bold tracking-tight text-[var(--text)]">{t('forYou')}</h2>
          <InfoTooltip text={t('recommendationsInfo')} />
        </div>

        <div className="flex items-center gap-1.5">
          <div className="hidden items-center gap-1 sm:flex">
            {typeTabs.map((tab) => (
              <button
                key={tab.id || 'all'}
                type="button"
                onClick={() => setMediaType(tab.id)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  mediaType === tab.id
                    ? 'bg-[var(--container-2)] text-[var(--text)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {knobs.length > 0 && (
            <button
              type="button"
              onClick={() => setTuneOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                tuneOpen
                  ? 'border-nonsprimary/50 bg-[var(--primary-soft)] text-nonsprimary'
                  : 'border-[var(--border-subtle)] bg-[var(--container)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <IoOptionsOutline className="h-3.5 w-3.5" />
              <span>{t('tuneRecommendations')}</span>
            </button>
          )}
        </div>
      </div>

      {/* User-tunable knobs panel */}
      {tuneOpen && knobs.length > 0 && (
        <div className="mb-4 rounded-xl bg-[var(--surface)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    preset === p.id
                      ? 'bg-nonsprimary text-white'
                      : 'bg-[var(--container-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {formatPresetName(p.id)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={resetKnobs}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <IoRefreshOutline className="h-3.5 w-3.5" />
              <span>{t('reset')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {knobs.map((k) => {
              const { title, low, high } = splitKnobLabel(k)
              const val = knobValues[k.id] ?? k.default ?? (k.min + k.max) / 2
              return (
                <div key={k.id} className="space-y-1.5">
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
                      setPreset('')
                      setKnobValues((prev) => ({ ...prev, [k.id]: next }))
                    }}
                    className="h-1.5 w-full cursor-pointer accent-nonsprimary"
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Horizontal rail of recommended works */}
      <div className={`flex gap-3.5 overflow-x-auto pb-2 transition-opacity [scrollbar-color:var(--surface-active)_transparent] [scrollbar-width:thin] ${loading ? 'opacity-60' : 'opacity-100'}`}>
        {items.map((item) => {
          const m = item.media
          const to = mediaPath({ id: String(m.id), uuid: m.uuid, type: m.type })
          const creator = m.author || m.director
          return (
            <div key={m.id} className="flex w-[128px] flex-shrink-0 flex-col sm:w-[144px]">
              <Link to={to} className="group relative block aspect-[2/3] w-full overflow-hidden rounded-[5px] bg-[var(--container-2)]">
                <BookCover
                  url={m.cover_url}
                  title={m.title}
                  author={creator}
                  alt={m.title}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <TypeBadge type={m.type} position="top-1.5 right-1.5" size="h-5 w-5" iconSize="h-2.5 w-2.5" />
              </Link>

              <Link
                to={to}
                className="mt-2 line-clamp-1 text-xs font-semibold text-[var(--text)] transition-colors hover:text-nonsprimary"
              >
                {m.title}
              </Link>

              {creator && (
                <p className="truncate text-[11px] text-[var(--text-muted)]">{creator}</p>
              )}

              {item.reason && (
                <button
                  type="button"
                  onClick={() => void openExplain(item)}
                  className="mt-1 line-clamp-1 text-left text-[10px] font-medium text-nonsprimary/90 hover:underline"
                  title={item.reason}
                >
                  {item.reason}
                </button>
              )}
            </div>
          )
        })}
      </div>

      {/* Explain modal (portalled to body so parent CSS transforms never clip fixed positioning) */}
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
                  <p className="flex items-center gap-1 text-xs font-semibold text-nonsprimary">
                    {t('whyThis')}
                    <InfoTooltip text={t('recommendationsInfo')} />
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
                          <div
                            key={sig.signal || i}
                            className="rounded-xl bg-[var(--surface)] px-3 py-2"
                          >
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
                              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                {sig.because}
                              </p>
                            )}
                            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--container-2)]">
                              <div
                                className="h-full rounded-full bg-nonsprimary"
                                style={{ width: `${pct}%` }}
                              />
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
