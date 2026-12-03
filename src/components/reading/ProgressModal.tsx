import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { IoClose, IoChevronDown, IoCheckmarkDoneOutline, IoInformationCircle, IoTvOutline, IoPencilOutline, IoCloseCircleOutline } from 'react-icons/io5'
import { authedFetch } from '@/lib/api'
import { useScrollLock } from '@/lib/useScrollLock'
import { libraryService } from '@/services/libraryService'
import type { MediaItem } from '@/types'
import { useLanguage } from '@/contexts/LanguageContext'
import { Link } from '@/lib/router'
import { mediaPath } from '@/lib/paths'
import ConfirmModal from '@/components/ui/ConfirmModal'
import BookCover from '@/components/media/BookCover'
import { useToast } from '@/components/ui/Toast'
import CustomPagesHint from '@/components/ui/CustomPagesHint'

type Props = {
  isOpen: boolean
  item: MediaItem | null
  /** Total pages to measure against — the reader's own correction if set, else
   *  the selected edition's, else the work's. */
  total?: number
  /** The reader's own page-count correction, when they've set one (0/undefined =
   *  none). When set, `total` reflects it and the modal marks it as custom. */
  customPages?: number
  /** Notifies the parent when the reader saves a page-count correction (see the
   *  "wrong page count?" dialog), so it can update the progress total live. */
  onCustomPagesChange?: (pages: number) => void
  onClose: () => void
  /** Called after progress (or a note) was saved successfully, just before the
   *  modal closes — lets the parent refresh whatever shows this item's progress. */
  onSaved?: (info: { page: number; pct: number }) => void
  // Called when the user hits "Finished" — the parent swaps in the ending modal.
  onFinish: () => void
  // Called when the user hits "Did not finish" — the parent swaps in the DNF modal.
  // The button is hidden when not provided.
  onDnf?: () => void
}

// Series episodes from GET /api/media/:id/episodes (grouped by season).
interface Episode {
  id: number
  season: number
  number: number
  title?: string
  overview?: string
  air_date?: string
  still_url?: string
}
interface EpisodesResponse {
  seasons: { season: number; episodes: Episode[] }[]
  watched: Record<string, number>
  watched_count: number
  total: number
}

// "Update progress" modal: where am I in this book/series? Books track the
// current page; series tick off watched episodes. The "Finished" button hands
// off to the ending (rate/review/dates) modal.
export default function ProgressModal({ isOpen, item, total: totalProp, customPages, onCustomPagesChange, onClose, onSaved, onFinish, onDnf }: Props) {
  const { t } = useLanguage()
  // Lives here (not in a parent) so the toast outlives the modal closing.
  const toast = useToast()
  const isBook = item?.type === 'book'

  const [mode, setMode] = useState<'pages' | 'pct'>('pages')
  const [page, setPage] = useState('')
  const [note, setNote] = useState('')
  const [share, setShare] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [episodes, setEpisodes] = useState<EpisodesResponse | null>(null)
  // Explicit expand/collapse per season; unset seasons default to collapsed when
  // fully watched (so a 15-season show isn't an endless wall of episodes).
  const [openSeasons, setOpenSeasons] = useState<Record<number, boolean>>({})
  // The episode whose info card is showing, anchored to the clicked corner button
  // (rendered via a portal so it isn't clipped by the scrollable season list).
  const [info, setInfo] = useState<{ ep: Episode; x: number; y: number } | null>(null)
  // A local override of the progress total, applied the moment the reader saves
  // a page-count correction — so the bar/percent update without waiting for the
  // parent to refetch signals. Null until they do; the `total` prop wins otherwise.
  const [customTotal, setCustomTotal] = useState<number | null>(null)
  const [editingPages, setEditingPages] = useState(false)
  const [pagesInput, setPagesInput] = useState('')
  const [currentInput, setCurrentInput] = useState('')

  useEffect(() => {
    if (!isOpen || !item) return
    setMode('pages')
    setPage('')
    setNote('')
    setSaved(false)
    setEpisodes(null)
    setOpenSeasons({})
    setInfo(null)
    setCustomTotal(null)
    let cancelled = false

    if (item.type === 'book') {
      libraryService.getProgress(item.id).then((entries) => {
        if (cancelled || entries.length === 0) return
        const latest = entries[0]
        if (latest.page > 0) {
          setMode('pages')
          setPage(String(latest.page))
        } else if (latest.progress_pct > 0) {
          setMode('pct')
          setPage(String(latest.progress_pct))
        }
      })
    } else {
      authedFetch(`/api/media/${item.id}/episodes`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !cancelled && setEpisodes(d))
        .catch(() => {})
    }

    return () => {
      cancelled = true
    }
  }, [isOpen, item])

  useScrollLock(isOpen && !!item)

  if (!isOpen || !item) return <>{toast.node}</>

  const total = customTotal ?? (totalProp || item.pages || 0)
  // Whether `total` is the reader's own correction (this session's save, or one
  // saved earlier and carried in via `customPages`) rather than the catalog's —
  // shown with a dotted underline so it reads as user-set.
  const isCustomTotal = customTotal !== null || (customPages ?? 0) > 0

  const inputNum = parseFloat(page)
  const validInput = !Number.isNaN(inputNum) && inputNum >= 0

  // Derive pct and pageNum from whichever mode is active
  const pct: number = (() => {
    if (!validInput) return 0
    if (mode === 'pct') return Math.min(inputNum, 100)
    return total > 0 ? Math.min(100, (inputNum / total) * 100) : 0
  })()
  const pageNum: number = (() => {
    if (!validInput) return 0
    if (mode === 'pages') return Math.round(inputNum)
    return total > 0 ? Math.round((inputNum / 100) * total) : 0
  })()

  const isOver = mode === 'pages' && total > 0 && inputNum > total

  const openEditPages = () => {
    setPagesInput(total > 0 ? String(total) : '')
    setCurrentInput(mode === 'pages' ? page : String(pageNum))
    setEditingPages(true)
  }

  const saveCustomPages = () => {
    const newTotal = parseInt(pagesInput, 10)
    if (!Number.isNaN(newTotal) && newTotal > 0) {
      setCustomTotal(newTotal)
      onCustomPagesChange?.(newTotal)
      // Persist as a per-user shelf override — best-effort, so the dialog closes
      // even if the write fails; the local override still reflects the change.
      libraryService.setCustomPages(item.id, newTotal).catch(() => {})
    }
    const newCurrent = parseFloat(currentInput)
    if (!Number.isNaN(newCurrent) && newCurrent >= 0) {
      setMode('pages')
      setPage(String(newCurrent))
      setSaved(false)
    }
    setEditingPages(false)
  }

  const savePage = async () => {
    if (!validInput || inputNum <= 0) return
    setSaving(true)
    setSaved(false)
    try {
      await libraryService.logProgress(item.id, { page: pageNum, pct: Math.round(pct), note, share })
      setSaved(true)
      toast.show(`${t('progressUpdated')} · ${Math.round(pct)}%`)
      onSaved?.({ page: pageNum, pct: Math.round(pct) })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  // Series have no single "save" step (each episode toggle saves itself
  // immediately) — a note needs its own action, logged against the current
  // watched percentage so it reads the same as a book's "30% — seems boring".
  const saveSeriesNote = async () => {
    if (!note.trim()) return
    setSaving(true)
    setSaved(false)
    try {
      const pct = episodes && episodes.total > 0 ? Math.round((episodes.watched_count / episodes.total) * 100) : 0
      await libraryService.logProgress(item.id, { pct, note, share })
      setSaved(true)
      toast.show(t('progressUpdated'))
      onSaved?.({ page: 0, pct })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  // Open/move the episode info card to the clicked corner button (toggles off if
  // the same episode is clicked again).
  const showInfo = (e: React.MouseEvent, ep: Episode) => {
    e.stopPropagation()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setInfo((cur) => (cur?.ep.id === ep.id ? null : { ep, x: r.right, y: r.bottom }))
  }

  const toggleEpisode = async (episodeId: number, watched: boolean) => {
    setEpisodes((prev) => {
      if (!prev) return prev
      const next = { ...prev.watched }
      if (watched) next[episodeId] = Math.floor(Date.now() / 1000)
      else delete next[episodeId]
      return { ...prev, watched: next, watched_count: Object.keys(next).length }
    })
    await libraryService.setEpisodeWatched(episodeId, watched)
  }

  return (
    <div onClick={onClose} className="fixed inset-0 z-[70] flex items-center justify-center overscroll-contain bg-[var(--overlay)] px-4 pb-28 pt-4 sm:p-4">
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col gap-3 overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border)] bg-[var(--container)] p-4"
      >
        <div className="flex items-start gap-3">
          {/* What you're updating: cover, title and author — tapping either
              opens the work's page. */}
          <Link
            to={mediaPath(item)}
            onClick={onClose}
            aria-label={item.title}
            className="relative aspect-[2/3] w-10 flex-shrink-0 overflow-hidden rounded-md bg-[var(--container-2)] shadow-sm"
          >
            <BookCover url={item.coverUrl} title={item.title} author={item.author} alt={item.title} className="h-full w-full object-cover" />
          </Link>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t('updateProgress')}
            </h3>
            <Link
              to={mediaPath(item)}
              onClick={onClose}
              className="line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--text)] hover:text-nonsprimary"
            >
              {item.title}
            </Link>
            {item.author && <p className="truncate text-xs text-[var(--text-muted)]">{item.author}</p>}
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
          >
            <IoClose className="h-5 w-5" />
          </button>
        </div>

        {/* Book: current page / percent + progress bar */}
        {isBook && (
          <div className="flex flex-col gap-2.5">
            {/* Mode toggle */}
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[var(--text)]">
                {mode === 'pages' ? t('currentPage') : t('percentLabel')}
              </span>
              <div className="flex rounded-lg bg-[var(--surface)] p-0.5 text-xs font-medium">
                {(['pages', 'pct'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                    if (m === mode) return
                    setSaved(false)
                    const cur = parseFloat(page)
                    if (!Number.isNaN(cur) && cur > 0) {
                      if (m === 'pct') {
                        // pages → pct
                        const computed = total > 0 ? Math.min(100, Math.round((cur / total) * 100)) : 0
                        setPage(computed > 0 ? String(computed) : '')
                      } else {
                        // pct → pages
                        const computed = total > 0 ? Math.round((cur / 100) * total) : 0
                        setPage(computed > 0 ? String(computed) : '')
                      }
                    }
                    setMode(m)
                  }}
                    className={`rounded-md px-3 py-1 transition-colors ${
                      mode === m
                        ? 'bg-[var(--surface-active)] text-[var(--text)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {m === 'pages' ? t('pagesLabel') : '%'}
                  </button>
                ))}
              </div>
            </div>

            {/* Input row */}
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={mode === 'pct' ? 100 : total || undefined}
                value={page}
                onChange={(e) => { setPage(e.target.value); setSaved(false) }}
                placeholder={mode === 'pct' ? '0 – 100' : total ? `0 – ${total}` : t('page')}
                className={`h-10 w-32 rounded-lg border bg-[var(--input)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none focus:ring-2 transition-colors ${
                  isOver
                    ? 'border-[#e07070] focus:ring-[#e07070]/30'
                    : 'border-[var(--border-subtle)] focus:ring-[var(--primary-ring)]'
                }`}
              />
              {mode === 'pages' && total > 0 && (
                <span className={`text-sm ${isOver ? 'text-[#d45c5c]' : 'text-[var(--text-muted)]'}`}>
                  /{' '}
                  {isCustomTotal ? (
                    <CustomPagesHint label={t('customPagesHintSelf')}>{total}</CustomPagesHint>
                  ) : (
                    total
                  )}
                </span>
              )}
              {mode === 'pct' && validInput && (
                <span className="text-sm text-[var(--text-muted)]">{Math.round(pct)}%</span>
              )}
              <button
                type="button"
                onClick={openEditPages}
                title={t('wrongPageCount')}
                className="ml-auto flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-nonsprimary"
              >
                <IoPencilOutline className="h-4 w-4" />
              </button>
            </div>

            {/* Progress bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${Math.min(pct, 100)}%`,
                  backgroundColor: isOver ? '#e07070' : 'var(--nonsprimary, #7c6af7)',
                }}
              />
            </div>
          </div>
        )}

        {/* Series: tick off watched episodes */}
        {!isBook && (
          <div className="flex min-h-0 flex-1 flex-col gap-2">
            {episodes && episodes.total > 0 ? (
              <>
                <p className="text-xs text-[var(--text-muted)]">
                  {t('watchedOfTotal', { watched: episodes.watched_count, total: episodes.total })}
                </p>
                <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain pr-1">
                  {episodes.seasons.map((s) => {
                    const seen = s.episodes.filter((ep) => episodes.watched[ep.id]).length
                    const full = s.episodes.length > 0 && seen === s.episodes.length
                    const open = openSeasons[s.season] ?? !full
                    return (
                      <div key={s.season} className="border-b border-[var(--border-subtle)] last:border-b-0">
                        <button
                          onClick={() => setOpenSeasons((prev) => ({ ...prev, [s.season]: !open }))}
                          className="flex w-full items-center justify-between gap-2 py-2.5 text-left"
                        >
                          <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                            <IoChevronDown className={`h-4 w-4 transition-transform ${open ? '' : '-rotate-90'}`} />
                            {t('season')} {s.season}
                          </span>
                          <span className={`text-xs font-medium ${full ? 'text-nonsprimary' : 'text-[var(--text-muted)]'}`}>
                            {seen}/{s.episodes.length}
                            {full ? ' ✓' : ''}
                          </span>
                        </button>
                        {open && (
                          <div className="grid grid-cols-5 gap-2.5 pb-3 pt-1 sm:grid-cols-8">
                            {s.episodes.map((ep) => {
                              const watched = !!episodes.watched[ep.id]
                              return (
                                <div key={ep.id} className="group relative">
                                  <button
                                    onClick={() => toggleEpisode(ep.id, !watched)}
                                    title={ep.title || `S${ep.season}E${ep.number}`}
                                    className={`flex h-11 w-full items-center justify-center rounded-md border text-sm font-medium transition-colors ${
                                      watched
                                        ? 'border-nonsprimary bg-[var(--primary-soft)] text-nonsprimary'
                                        : 'border-[var(--border-subtle)] bg-[var(--input)] text-[var(--text-muted)] hover:border-nonsprimary hover:text-[var(--text)]'
                                    }`}
                                  >
                                    {ep.number}
                                  </button>
                                  {/* corner info button — always shown on touch, hover-revealed on
                                      desktop; tap/click opens the info card. */}
                                  <button
                                    onClick={(e) => showInfo(e, ep)}
                                    title={t('episodeInfo')}
                                    className={`absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--container)] text-[var(--text-muted)] shadow transition-opacity hover:text-nonsprimary ${
                                      info?.ep.id === ep.id
                                        ? 'text-nonsprimary opacity-100'
                                        : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                                    }`}
                                  >
                                    <IoInformationCircle className="h-4 w-4" />
                                  </button>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-[var(--text-muted)]">
                <IoTvOutline className="h-6 w-6 text-[var(--placeholder)]" />
                {episodes ? t('noEpisodes') : t('loading')}
              </div>
            )}
          </div>
        )}

        {/* Note — a short thought at this point in the book/series ("30% —
            seems boring so far"), plus the save action: books update
            page/percent + note together here; series (no single save step —
            each episode toggle saves itself) get their own small save action
            for just the note, logged against the current watched percentage. */}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-[var(--text)]">{t('progressNote')}</label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => { setNote(e.target.value); setSaved(false) }}
            placeholder={t('progressNotePlaceholder')}
            className="resize-none rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] p-2.5 text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
          />
          <div className="flex items-center justify-between gap-3">
          {isBook ? (
            <button
              onClick={savePage}
              disabled={saving || !validInput || inputNum <= 0}
              className="h-9 flex-shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] px-4 text-sm font-medium text-[var(--text)] transition-colors hover:border-nonsprimary hover:text-nonsprimary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? t('saving') : saved ? t('saved') : t('updateProgress')}
            </button>
          ) : (
            <button
              onClick={saveSeriesNote}
              disabled={saving || !note.trim()}
              className="h-9 flex-shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-nonsprimary hover:text-nonsprimary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? t('saving') : saved ? t('saved') : t('saveNote')}
            </button>
          )}
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-muted)]">
            <input
              type="checkbox"
              checked={share}
              onChange={(e) => setShare(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[var(--border-subtle)]"
            />
            {t('shareToFeed')}
          </label>
          </div>
        </div>

        {/* The "done with it" action — kept visually separate and prominent so it
            isn't mistaken for the update-progress button above. */}
        <div className="flex flex-col gap-2 border-t border-[var(--divider)] pt-3">
          <p className="text-xs text-[var(--text-muted)]">
            {isBook ? t('finishedReadingHint') : t('finishedWatchingHint')}
          </p>
          <div className="flex gap-2">
            <button
              onClick={onFinish}
              className="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-nonsprimary bg-[var(--primary-soft)] text-sm font-semibold text-nonsprimary transition-opacity hover:opacity-80"
            >
              <IoCheckmarkDoneOutline className="h-5 w-5 flex-shrink-0" />
              <span className="truncate">{t('imFinished')}</span>
            </button>
            {onDnf && (
              <button
                onClick={onDnf}
                className="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-2 text-sm font-medium text-[var(--text-muted)] transition-colors hover:border-[#647da3] hover:text-[#647da3]"
              >
                <IoCloseCircleOutline className="h-5 w-5 flex-shrink-0" />
                <span className="truncate">{t('didNotFinish')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Episode info card, portalled to the body so the scrollable season list
          can't clip it. Anchored to the clicked corner button, clamped to view.
          A transparent backdrop dismisses it on a tap/click anywhere. */}
      {info &&
        createPortal(
          <>
            <div
              onClick={(e) => {
                // Portal events bubble through the React tree (into the modal's
                // onClose) — stop here so dismissing the card doesn't close the modal.
                e.stopPropagation()
                setInfo(null)
              }}
              style={{ position: 'fixed', inset: 0, zIndex: 89 }}
            />
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: Math.min(info.x - 8, window.innerWidth - 232),
                top: Math.min(info.y + 6, window.innerHeight - 200),
                width: 224,
                zIndex: 90,
              }}
              className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--container)] shadow-xl"
            >
            {info.ep.still_url ? (
              <img src={info.ep.still_url} alt="" className="aspect-video w-full object-cover" />
            ) : null}
            <div className="p-2.5">
              <p className="text-sm font-semibold leading-snug text-[var(--text)]">
                {info.ep.title || `S${info.ep.season}E${info.ep.number}`}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                S{info.ep.season} · E{info.ep.number}
                {info.ep.air_date ? ` · ${info.ep.air_date}` : ''}
              </p>
              {info.ep.overview ? (
                <p className="mt-1.5 line-clamp-4 text-xs leading-5 text-[var(--text-muted)]">{info.ep.overview}</p>
              ) : null}
              </div>
            </div>
          </>,
          document.body,
        )}

      {editingPages && (
        <ConfirmModal
          title={t('wrongPageCount')}
          confirmText={t('save')}
          cancelText={t('cancel')}
          variant="primary"
          onConfirm={saveCustomPages}
          onCancel={() => setEditingPages(false)}
          message={
            <>
              <p>{t('wrongPageCountPrompt')}</p>
              <Link
                to={mediaPath(item)}
                onClick={() => { setEditingPages(false); onClose() }}
                className="mt-2 inline-block font-medium text-nonsprimary hover:underline"
              >
                {t('changeEdition')}
              </Link>
              <div className="mt-3 flex items-center gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <label className="text-xs font-medium text-[var(--text)]">{t('numberOfPages')}</label>
                  <input
                    type="number"
                    min={1}
                    value={pagesInput}
                    onChange={(e) => setPagesInput(e.target.value)}
                    className="h-8 w-full min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] px-2 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <label className="text-xs font-medium text-[var(--text)]">{t('currentPage')}</label>
                  <input
                    type="number"
                    min={0}
                    value={currentInput}
                    onChange={(e) => setCurrentInput(e.target.value)}
                    className="h-8 w-full min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] px-2 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
                  />
                </div>
              </div>
            </>
          }
        />
      )}
    </div>
  )
}
