'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from '@/lib/router'
import {
  getEpisodeByNumber,
  getEpisodeByUuid,
  type EpisodeDetailResponse,
} from '@/services/episodeService'
import { mediaPath } from '@/lib/paths'
import { useLanguage } from '@/contexts/LanguageContext'
import {
  IoCalendarOutline,
  IoCheckmark,
  IoCheckmarkCircle,
  IoClose,
  IoShareOutline,
  IoTimeOutline,
} from 'react-icons/io5'

export type EpisodeModalTarget =
  | { kind: 'uuid'; uuid: string }
  | { kind: 'number'; mediaKey: string | number; season: number; number: number; fallbackSeriesTitle?: string }

function setEpisodeQueryParam(uuid: string | null) {
  if (typeof window === 'undefined') return
  try {
    const url = new URL(window.location.href)
    if (uuid) {
      url.searchParams.set('episode', uuid)
    } else {
      url.searchParams.delete('episode')
    }
    window.history.replaceState(window.history.state, '', url.toString())
  } catch {
    /* ignore history restrictions */
  }
}

export default function EpisodeModal({
  target,
  onClose,
}: {
  target: EpisodeModalTarget | null
  onClose: () => void
}) {
  const { t } = useLanguage()
  const [data, setData] = useState<EpisodeDetailResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!target) {
      setData(null)
      setNotFound(false)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setNotFound(false)
    setData(null)

    const req =
      target.kind === 'uuid'
        ? getEpisodeByUuid(target.uuid)
        : getEpisodeByNumber(target.mediaKey, target.season, target.number)

    req
      .then((res) => {
        if (cancelled) return
        if (!res) {
          setNotFound(true)
        } else {
          setData(res)
          if (res.episode.uuid) {
            setEpisodeQueryParam(res.episode.uuid)
          }
        }
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setNotFound(true)
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [target])

  const handleClose = () => {
    setEpisodeQueryParam(null)
    onClose()
  }

  // Close on Escape and lock body scroll while open.
  useEffect(() => {
    if (!target) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose()
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const handleShare = async () => {
    const epUuid = data?.episode.uuid || (target?.kind === 'uuid' ? target.uuid : '')
    if (!epUuid) return
    const basePath = data?.series
      ? mediaPath({ type: 'series', uuid: data.series.uuid, id: String(data.series.id) })
      : window.location.pathname
    const shareUrl = `${window.location.origin}${basePath}?episode=${encodeURIComponent(epUuid)}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(t('share'), shareUrl)
    }
  }

  if (!target || typeof document === 'undefined') return null

  const ep = data?.episode
  const series = data?.series
  const code = ep
    ? `S${ep.season}E${ep.number}`
    : target.kind === 'number'
      ? `S${target.season}E${target.number}`
      : ''
  const seriesHref = series
    ? mediaPath({ type: 'series', uuid: series.uuid, id: String(series.id) })
    : undefined

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Still image header when available */}
        {ep?.still_url ? (
          <div className="relative aspect-[16/9] w-full bg-[var(--container-2)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={ep.still_url}
              alt={ep.title || code}
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[var(--container)] to-transparent" />
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('close')}
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/75"
            >
              <IoClose className="h-5 w-5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between border-b border-[var(--divider)] px-5 py-3.5">
            <span className="rounded-md bg-[var(--primary-soft)] px-2 py-0.5 text-xs font-semibold tabular-nums text-nonsprimary">
              {code || t('episodes')}
            </span>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('close')}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <IoClose className="h-5 w-5" />
            </button>
          </div>
        )}

        <div className="p-5">
          {loading ? (
            <div className="animate-pulse space-y-3 py-2">
              <div className="h-3.5 w-28 rounded bg-[var(--container-2)]" />
              <div className="h-5 w-3/4 rounded bg-[var(--container-2)]" />
              <div className="space-y-2 pt-2">
                <div className="h-3 w-full rounded bg-[var(--container-2)]" />
                <div className="h-3 w-11/12 rounded bg-[var(--container-2)]" />
                <div className="h-3 w-4/5 rounded bg-[var(--container-2)]" />
              </div>
            </div>
          ) : notFound || !ep ? (
            <p className="py-6 text-center text-sm text-[var(--text-muted)]">{t('itemNotFound')}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {ep.still_url && (
                  <span className="rounded-md bg-[var(--primary-soft)] px-2 py-0.5 text-xs font-semibold tabular-nums text-nonsprimary">
                    {code}
                  </span>
                )}
                {series && seriesHref && (
                  <Link
                    to={seriesHref}
                    onClick={handleClose}
                    className="truncate text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-nonsprimary hover:underline"
                  >
                    {series.title}
                  </Link>
                )}
                {ep.watched && (
                  <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-emerald-500">
                    <IoCheckmarkCircle className="h-3.5 w-3.5" />
                    {t('watched')}
                  </span>
                )}
              </div>

              <h3 className="mt-1.5 text-lg font-bold leading-snug text-[var(--text)]">
                {ep.title || code}
              </h3>

              {(ep.air_date || (ep.runtime_min ?? 0) > 0) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                  {ep.air_date && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <IoCalendarOutline className="h-3.5 w-3.5" />
                      {ep.air_date}
                    </span>
                  )}
                  {(ep.runtime_min ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <IoTimeOutline className="h-3.5 w-3.5" />
                      {ep.runtime_min} min
                    </span>
                  )}
                </div>
              )}

              <p className="mt-3.5 text-sm leading-relaxed text-[var(--text)]/90">
                {ep.overview?.trim() || (
                  <span className="italic text-[var(--text-muted)]">{t('noDescription')}</span>
                )}
              </p>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-[var(--divider)] pt-3.5">
                {seriesHref ? (
                  <Link
                    to={seriesHref}
                    onClick={handleClose}
                    className="text-xs font-medium text-nonsprimary hover:underline"
                  >
                    {series?.title}
                  </Link>
                ) : (
                  <span />
                )}

                {ep.uuid && (
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--surface-hover)] ${
                      copied ? 'text-nonsprimary' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {copied ? (
                      <>
                        <IoCheckmark className="h-4 w-4" />
                        <span>{t('copied')}</span>
                      </>
                    ) : (
                      <>
                        <IoShareOutline className="h-4 w-4" />
                        <span>{t('share')}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
