'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IoAdd, IoCheckmark, IoClose, IoFolderOutline, IoSearch } from 'react-icons/io5'
import { useScrollLock } from '@/lib/useScrollLock'
import { useLanguage } from '@/contexts/LanguageContext'
import { useCollections } from '@/contexts/CollectionContext'
import { libraryService } from '@/services/libraryService'
import { catalogService, type CatalogItem } from '@/services/catalogService'
import { collectionService } from '@/services/collectionService'
import BookCover from '@/components/media/BookCover'
import TypeBadge from '@/components/badges/TypeBadge'
import type { Collection, MediaItem, MediaType } from '@/types'

type PickableMedia = {
  id: string
  uuid?: string
  type: MediaType
  title: string
  author?: string
  director?: string
  year?: number
  coverUrl?: string
}

interface Props {
  collection: Collection
  onClose: () => void
  onChanged: () => void
}

function PickerRow({
  item,
  added,
  busy,
  onClick,
}: {
  item: PickableMedia
  added: boolean
  busy: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
    >
      <span className="relative block aspect-[2/3] w-8 flex-shrink-0">
        <BookCover url={item.coverUrl} title={item.title} author={item.author} className="h-full w-full rounded object-cover" />
        <TypeBadge type={item.type} position="top-0 right-0" size="h-3.5 w-3.5" iconSize="h-2 w-2" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-[var(--text)]">{item.title}</span>
        <span className="block truncate text-xs text-[var(--text-muted)]">
          {[item.author || item.director, item.year].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span
        className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border transition-colors ${
          added
            ? 'border-nonsprimary bg-nonsprimary text-white'
            : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-muted)]'
        }`}
      >
        {added ? <IoCheckmark className="h-3.5 w-3.5" /> : <IoAdd className="h-4 w-4" />}
      </span>
    </button>
  )
}

export default function AddToCollectionModal({ collection, onClose, onChanged }: Props) {
  const { t } = useLanguage()
  const { refresh } = useCollections()
  const [q, setQ] = useState('')
  const [myLibrary, setMyLibrary] = useState<MediaItem[]>([])
  const [loadingLib, setLoadingLib] = useState(true)
  const [globalResults, setGlobalResults] = useState<CatalogItem[]>([])
  const [loadingGlobal, setLoadingGlobal] = useState(false)
  const [inColIds, setInColIds] = useState<Set<string>>(new Set())
  const [libIdSet, setLibIdSet] = useState<Set<string>>(new Set())
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set())
  const inputRef = useRef<HTMLInputElement>(null)

  useScrollLock(true)

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 30)
  }, [])

  // Load the user's library once so library matches appear first and instantly.
  useEffect(() => {
    let cancelled = false
    libraryService
      .getItems()
      .then((items) => {
        if (cancelled) return
        setMyLibrary(items)
        setLibIdSet(new Set(items.map((it) => String(it.id))))
        setInColIds(new Set(items.filter((it) => it.collectionIds?.includes(collection.id)).map((it) => String(it.id))))
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingLib(false)
      })
    return () => {
      cancelled = true
    }
  }, [collection.id])

  // Debounced global catalog search, matching PostComposer's MentionPicker.
  useEffect(() => {
    const trimmed = q.trim()
    if (!trimmed) {
      setGlobalResults([])
      setLoadingGlobal(false)
      return
    }
    let cancelled = false
    setLoadingGlobal(true)
    const timer = setTimeout(() => {
      catalogService
        .getCatalog(trimmed)
        .then((rows) => {
          if (!cancelled) setGlobalResults(rows.slice(0, 8))
        })
        .catch(() => {
          if (!cancelled) setGlobalResults([])
        })
        .finally(() => {
          if (!cancelled) setLoadingGlobal(false)
        })
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q])

  const trimmed = q.trim()

  const libraryMatches = useMemo(() => {
    if (!trimmed) {
      // Show items not yet in this collection first so it's immediately useful.
      const sorted = [...myLibrary].sort((a, b) => {
        const aIn = inColIds.has(String(a.id)) ? 1 : 0
        const bIn = inColIds.has(String(b.id)) ? 1 : 0
        return aIn - bIn
      })
      return sorted.slice(0, 12)
    }
    const needle = trimmed.toLowerCase()
    const matched = myLibrary.filter((it) => {
      const hay = `${it.title} ${it.author ?? ''} ${it.director ?? ''}`.toLowerCase()
      return hay.includes(needle)
    })
    matched.sort((a, b) => {
      const aStarts = a.title.toLowerCase().startsWith(needle) ? 0 : 1
      const bStarts = b.title.toLowerCase().startsWith(needle) ? 0 : 1
      return aStarts - bStarts
    })
    return matched.slice(0, 10)
  }, [myLibrary, trimmed, inColIds])

  const dedupedGlobal = useMemo(() => {
    if (!trimmed) return []
    const shownLibIds = new Set(libraryMatches.map((it) => String(it.id)))
    const shownLibUuids = new Set(libraryMatches.map((it) => it.uuid).filter(Boolean))
    return globalResults
      .filter((it) => !shownLibIds.has(String(it.id)) && (!it.uuid || !shownLibUuids.has(it.uuid)))
      .slice(0, 6)
  }, [globalResults, libraryMatches, trimmed])

  async function toggleItem(item: PickableMedia) {
    const key = String(item.id)
    if (busyIds.has(key)) return
    setBusyIds((prev) => new Set(prev).add(key))
    const currentlyIn = inColIds.has(key)

    try {
      if (!libIdSet.has(key)) {
        // Not on shelf yet: add to wishlist first, then assign to this collection.
        await libraryService.updateItem(key, { status: 'wishlist' })
        await collectionService.setItemCollections(key, [collection.id])
        setLibIdSet((prev) => new Set(prev).add(key))
        setInColIds((prev) => new Set(prev).add(key))
      } else {
        const existing = await collectionService.getItemCollections(key)
        const nextIds = currentlyIn
          ? existing.filter((id) => id !== collection.id)
          : Array.from(new Set([...existing, collection.id]))
        await collectionService.setItemCollections(key, nextIds)
        setInColIds((prev) => {
          const next = new Set(prev)
          if (currentlyIn) next.delete(key)
          else next.add(key)
          return next
        })
      }
      await refresh()
      onChanged()
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    }
  }

  if (typeof document === 'undefined') return null

  const hasLibrary = libraryMatches.length > 0
  const hasGlobal = trimmed.length > 0 && (loadingGlobal || dedupedGlobal.length > 0)

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-end justify-center bg-[var(--overlay)] backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up flex max-h-[82vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[var(--border)] bg-[var(--container)] shadow-2xl sm:max-w-md sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex flex-shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <IoFolderOutline className="h-4 w-4 flex-shrink-0 text-[var(--text-muted)]" />
            <h2 className="truncate text-sm font-semibold text-[var(--text)]">{collection.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close') || 'Close'}
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <IoClose className="h-4 w-4" />
          </button>
        </div>

        {/* Search input */}
        <div className="flex flex-shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2.5">
          <IoSearch className="h-4 w-4 flex-shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
            }}
            placeholder={t('addToCollectionSearchPlaceholder') || 'Search books, films, or series…'}
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                setQ('')
                inputRef.current?.focus()
              }}
              aria-label={t('clear') || 'Clear'}
              className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <IoClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2.5">
          {loadingLib && !hasLibrary ? (
            <p className="px-2 py-4 text-center text-xs text-[var(--text-muted)]">{t('loading')}</p>
          ) : !hasLibrary && !hasGlobal ? (
            <p className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">{t('noResults')}</p>
          ) : (
            <>
              {hasLibrary && (
                <div>
                  <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    {t('mentionFromLibrary')}
                  </p>
                  <div className="flex flex-col gap-0.5">
                    {libraryMatches.map((it) => (
                      <PickerRow
                        key={`lib-${it.id}`}
                        item={it}
                        added={inColIds.has(String(it.id))}
                        busy={busyIds.has(String(it.id))}
                        onClick={() => toggleItem(it)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {hasGlobal && (
                <div className={hasLibrary ? 'mt-2.5 border-t border-[var(--border-subtle)] pt-2.5' : ''}>
                  <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    {t('mentionGlobalSearch')}
                  </p>
                  {loadingGlobal ? (
                    <p className="px-2 py-1.5 text-xs text-[var(--text-muted)]">{t('loading')}</p>
                  ) : (
                    <div className="flex flex-col gap-0.5">
                      {dedupedGlobal.map((it) => (
                        <PickerRow
                          key={`cat-${it.id}`}
                          item={it}
                          added={inColIds.has(String(it.id))}
                          busy={busyIds.has(String(it.id))}
                          onClick={() => toggleItem(it)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
