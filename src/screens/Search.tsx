import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams, Link } from '@/lib/router'
import Layout from '../components/layout/Layout'
import CatalogCard from '@/components/media/CatalogCard'
import FinishModal from '@/components/reading/FinishModal'
import { catalogService } from '../services/catalogService'
import type { CatalogItem, PersonHit } from '../services/catalogService'
import { libraryService } from '../services/libraryService'
import type { MediaItem, MediaType, ShelfStatus } from '../types'
import { useLanguage } from '../contexts/LanguageContext'
import { useAuth } from '../contexts/AuthContext'
import { useLoginModal } from '../contexts/LoginModalContext'
import { IoSearchOutline, IoPersonOutline, IoPeopleOutline, IoAppsOutline, IoBookOutline, IoFilmOutline, IoTvOutline } from 'react-icons/io5'
import type { IconType } from 'react-icons'
import InfinityLoader from '@/components/ui/InfinityLoader'
import BoringAvatar from '@/components/ui/BoringAvatar'
import { searchUsers, type UserHit } from '../services/userService'
import { userPath } from '../lib/paths'
import { useRotatingPlaceholder } from '../lib/useRotatingPlaceholder'
import { defaultSearchTab, parseSearchSort, parseSearchTab, searchParamsFor, withSearchParam, type SearchSort, type SearchTab } from '../lib/searchParams'

const keyOf = (it: { type: string; title: string }) => `${it.type}:${it.title.trim().toLowerCase()}`
// Builds the minimal MediaItem shape FinishModal/ShelfStatusBar need from a catalog row.
const shelfItemOf = (it: CatalogItem): MediaItem => ({
  id: it.id, uuid: it.uuid, type: it.type, title: it.title, author: it.author, director: it.director,
  coverUrl: it.coverUrl, year: it.year, genre: it.genre, description: it.description,
})

// How many more of each type to import per "Load more" click. The limit sent to
// the server grows with the page so each press reaches further into the external
// results instead of re-importing the same first batch.
const BATCH = 8

// A local result with relevance (word_similarity of the query vs the title,
// 0..1) at or above this is a "real" hit; anything below is a weak fuzzy match
// (e.g. only one query word overlaps), which shouldn't stop the external-source
// import from also running.
const STRONG_MATCH = 0.8

type Filter = 'all' | MediaType
// What the results area shows: the catalog (with the type filter), people
// (authors, actors…) or users (SomeShelf accounts).
type Mode = 'catalog' | 'people' | 'users'

// Dedicated search-results page (its own /search route), split out of Discover so
// the two concerns don't share a screen. Reads the query from ?q= and searches the
// whole catalog local-first. External sources (Google Books / OpenLibrary / TMDB)
// are pulled in automatically when nothing local matches, and on demand via the
// repeatable "Load more" button. A type filter narrows the shown results.
export default function SearchPage() {
  const { t } = useLanguage()
  const { isAuthenticated, user: me } = useAuth()
  const { openLogin } = useLoginModal()
  const [params, setSearchParams] = useSearchParams()
  const q = params.get('q')?.trim() ?? ''
  // Mobile-only in-page search field (desktop edits the query via the navbar
  // search box instead). Kept in sync with ?q= so it reflects nav changes too.
  const [queryInput, setQueryInput] = useState(q)
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  // Shelf status per result (by keyOf), seeded from the user's library and
  // updated in place as they change status from the shelf-status bar.
  const [statusByKey, setStatusByKey] = useState<Map<string, ShelfStatus>>(new Map())
  const [finishItem, setFinishItem] = useState<CatalogItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [importing, setImporting] = useState(false)
  const [page, setPage] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [exhausted, setExhausted] = useState(false)
  // The tab (All/Books/Movies/Series/People/Users) and sort live in the URL
  // (?tab=, ?sort=) so they survive reloads, shared links and back/forward.
  // People and Users are separate results modes (each its own endpoint); the
  // rest filter the catalog. An @name query opens on Users (see lib/searchParams).
  const tab = parseSearchTab(params.get('tab'), q)
  const sort = parseSearchSort(params.get('sort'))
  const mode: Mode = tab === 'people' ? 'people' : tab === 'users' ? 'users' : 'catalog'
  const filter: Filter = mode === 'catalog' ? (tab as Filter) : 'all'
  const peopleMode = mode === 'people'
  // Tab clicks replace the history entry: Back leaves search instead of walking
  // back through every tab tried.
  const setTab = (next: SearchTab) => setSearchParams(withSearchParam(params, 'tab', next, defaultSearchTab(q)), { replace: true })
  const setSort = (next: SearchSort) => setSearchParams(withSearchParam(params, 'sort', next, 'relevance'), { replace: true })
  const [users, setUsers] = useState<UserHit[]>([])
  const [usersLoading, setUsersLoading] = useState(false)
  const searchPlaceholder = useRotatingPlaceholder(t('searchFor'), t('searchForWords'), !queryInput)
  const [people, setPeople] = useState<PersonHit[]>([])
  const [peopleLoading, setPeopleLoading] = useState(false)

  // Badge the given results with the user's shelf status, fetching status for
  // only those media ids (one small query) instead of pulling the whole shelf.
  // Merges into the existing map (keyed by keyOf) so it can top up appended
  // "Load more" pages without clobbering statuses already shown.
  const seedStatuses = useCallback(async (list: CatalogItem[]) => {
    if (!isAuthenticated) return
    const byId = await libraryService.getStatuses(list.map((it) => it.id))
    if (byId.size === 0) return
    setStatusByKey((prev) => {
      const next = new Map(prev)
      for (const it of list) {
        const s = byId.get(it.id)
        if (s) next.set(keyOf(it), s)
      }
      return next
    })
  }, [isAuthenticated])

  useEffect(() => {
    setQueryInput(q)
  }, [q])

  const submitQuery = () => {
    setSearchParams(searchParamsFor(queryInput, params))
  }

  useEffect(() => {
    // All setState happens inside the debounce callback (never synchronously in
    // the effect body), so this doesn't trigger cascading renders.
    const timer = setTimeout(async () => {
      if (!q) {
        setCatalog([])
        setImporting(false)
        setLoading(false)
        return
      }
      setLoading(true)
      setImporting(false)
      setPage(0)
      setExhausted(false)
      setStatusByKey(new Map()) // clear the previous query's badges
      const cat = await catalogService.getCatalog(q)
      if (cat.length > 0) {
        // Local hits exist — show them immediately. External results are pulled in
        // on demand via "Load more" so a single local match doesn't hide the rest.
        setCatalog(cat)
        setLoading(false)
        void seedStatuses(cat)
        if (cat.some((it) => (it.relevance ?? 0) >= STRONG_MATCH)) return
        // Every local hit is only a weak fuzzy match (shares a word with the
        // query, e.g. "project hail" -> "The Phoenix Project") — the result the
        // user wants is probably external. Import from external sources behind
        // the shown list; search-fill persists the imports and returns the whole
        // local catalog re-ranked, so the real match (e.g. "Project Hail Mary")
        // now leads.
        setImporting(true)
        const fill = await catalogService.searchFill(q, { limit: 5, series: true, force: true })
        setImporting(false)
        if (fill.items.length > 0) {
          setCatalog(fill.items)
          void seedStatuses(fill.items)
        }
        return
      }
      // Nothing in local catalog — auto-import books, movies and series in parallel.
      setLoading(false)
      setImporting(true)
      const fill = await catalogService.searchFill(q, { limit: 5, series: true })
      setImporting(false)
      setCatalog(fill.items)
      void seedStatuses(fill.items)
    }, q ? 300 : 0)
    return () => clearTimeout(timer)
  }, [q, seedStatuses])

  // People tab: debounced fuzzy name search against its own endpoint, only
  // while active — no external-source import step, unlike the catalog search.
  useEffect(() => {
    if (!peopleMode || !q) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPeople([])
      setPeopleLoading(false)
      return
    }
    let cancelled = false
    setPeopleLoading(true)
    const timer = setTimeout(async () => {
      const res = await catalogService.searchPeople(q)
      if (!cancelled) {
        setPeople(res)
        setPeopleLoading(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [peopleMode, q])

  // Users tab: debounced search of SomeShelf accounts (exact matches first —
  // the server ranks them). Signed-in only: profiles need an account anyway.
  useEffect(() => {
    if (mode !== 'users' || !q || !isAuthenticated) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUsers([])
      setUsersLoading(false)
      return
    }
    let cancelled = false
    setUsersLoading(true)
    const timer = setTimeout(async () => {
      const res = await searchUsers(q)
      if (!cancelled) {
        setUsers(res)
        setUsersLoading(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [mode, q, isAuthenticated])

  // Import the next batch of books, movies and series from external sources and
  // append the ones not already shown. When a press brings nothing new, the
  // external sources are exhausted for this query and the button is hidden.
  const handleLoadMore = async () => {
    if (loadingMore || !q) return
    const nextPage = page + 1
    setLoadingMore(true)
    try {
      const fill = await catalogService.searchFill(q, { limit: nextPage * BATCH, series: true, force: true })
      let added: CatalogItem[] = []
      setCatalog((prev) => {
        const seenIds = new Set(prev.map((it) => it.id))
        const seenKeys = new Set(prev.map(keyOf))
        added = fill.items.filter((it) => !seenIds.has(it.id) && !seenKeys.has(keyOf(it)))
        return [...prev, ...added]
      })
      setPage(nextPage)
      if (added.length === 0) setExhausted(true)
      else void seedStatuses(added)
    } finally {
      setLoadingMore(false)
    }
  }

  const inLibrary = (it: CatalogItem) => statusByKey.has(keyOf(it))

  // First status pick adds the item to the shelf (against the existing catalog
  // row via it.id, never creating a duplicate); later picks just update it.
  const handleStatusChange = async (it: CatalogItem, status: ShelfStatus) => {
    if (!isAuthenticated) {
      openLogin('shelf')
      return
    }
    // "Finished" gets the full rate/review/dates flow (same as the "in
    // progress" row on Home) instead of an immediate silent status flip.
    if (status === 'done') {
      setFinishItem(it)
      return
    }
    const key = keyOf(it)
    if (statusByKey.has(key)) {
      await libraryService.updateItem(it.id, { status })
    } else {
      const payload: Omit<MediaItem, 'id'> & { id?: string } = {
        id: it.id,
        type: it.type,
        title: it.title,
        author: it.author,
        director: it.director,
        coverUrl: it.coverUrl,
        year: it.year,
        genre: it.genre,
        description: it.description,
        status,
      }
      await libraryService.addItem(payload)
    }
    setStatusByKey((prev) => new Map(prev).set(key, status))
  }

  // Per-type counts drive the filter tabs; the shown grid is filtered by the
  // active tab.
  const counts = useMemo(() => {
    const c = { book: 0, movie: 0, series: 0 }
    for (const it of catalog) c[it.type] += 1
    return c
  }, [catalog])
  const shown = useMemo(() => {
    const list = filter === 'all' ? catalog : catalog.filter((it) => it.type === filter)
    if (sort !== 'popular') return list
    // Stable sort by shelf-count (popularity) desc; keeps relevance order among ties.
    return [...list].sort((a, b) => b.popularity - a.popularity)
  }, [catalog, filter, sort])

  const tabs: { key: Filter; label: string; count: number; icon: IconType }[] = [
    { key: 'all', label: t('filterAll'), count: catalog.length, icon: IoAppsOutline },
    { key: 'book', label: t('books'), count: counts.book, icon: IoBookOutline },
    { key: 'movie', label: t('movies'), count: counts.movie, icon: IoFilmOutline },
    { key: 'series', label: t('seriesPlural'), count: counts.series, icon: IoTvOutline },
  ]

  return (
    <Layout>
      {/* Mobile-only query field — desktop edits the query via the navbar search box instead. */}
      <div className="relative mb-4 lg:hidden">
        <IoSearchOutline className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submitQuery()}
          onBlur={submitQuery}
          placeholder={searchPlaceholder}
          aria-label={t('globalSearch')}
          className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--input)] pl-11 pr-3 text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
        />
      </div>

      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)] md:text-[1.75rem] md:leading-9">
          {q ? t('searchResults', { q }) : t('search')}
        </h1>
        {q && <p className="mt-1 text-sm text-[var(--text-muted)]">{t('searchSubtitle')}</p>}
      </div>

      {!q ? (
        <div className="flex flex-col items-center gap-3 py-24 text-center text-[var(--text-muted)]">
          <IoSearchOutline className="h-8 w-8" />
          <p className="text-sm">{t('searchPrompt')}</p>
        </div>
      ) : (
        <>
          {/* Type filter + People toggle + sort — always shown once there's a
              query, so switching into/out of People mode doesn't wait on the
              catalog fetch. */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-1">
                {tabs.map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setTab(tab.key)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                      mode === 'catalog' && filter === tab.key
                        ? 'bg-[var(--surface-active)] text-[var(--text)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <tab.icon className="h-4 w-4" />
                    {tab.label}
                    <span className="text-xs text-[var(--text-muted)]">{tab.count}</span>
                  </button>
                ))}
              </div>
              {/* People — a separate button, not part of the type-filter group
                  (it searches a different endpoint, people by name), but styled
                  identically to those tabs so it reads as one consistent set. */}
              <button
                onClick={() => setTab(mode === 'people' ? 'all' : 'people')}
                className={`flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium transition-colors ${
                  peopleMode
                    ? 'bg-[var(--surface-active)] text-[var(--text)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <IoPersonOutline className="h-4 w-4" />
                {t('people')}
              </button>
              {/* Users — SomeShelf accounts, by username or name. */}
              <button
                onClick={() => setTab(mode === 'users' ? 'all' : 'users')}
                className={`flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium transition-colors ${
                  mode === 'users'
                    ? 'bg-[var(--surface-active)] text-[var(--text)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <IoPeopleOutline className="h-4 w-4" />
                {t('usersTab')}
              </button>
            </div>
            {mode === 'catalog' && (
              <div className="inline-flex gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-1">
                {(['relevance', 'popular'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setSort(s)}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                      sort === s
                        ? 'bg-[var(--surface-active)] text-[var(--text)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    {s === 'relevance' ? t('sortRelevance') : t('sortPopular')}
                  </button>
                ))}
              </div>
            )}
          </div>

          {mode === 'users' ? (
            !isAuthenticated ? (
              <div className="flex flex-col items-center gap-3 py-16 text-center">
                <p className="text-sm text-[var(--text-muted)]">{t('usersSignInPrompt')}</p>
                <button
                  onClick={() => openLogin('profile')}
                  className="rounded-xl bg-nonsprimary px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-nonsprimaryfocus"
                >
                  {t('authSignIn')}
                </button>
              </div>
            ) : usersLoading ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-16 animate-pulse rounded-xl bg-[var(--surface)]" />
                ))}
              </div>
            ) : users.length === 0 ? (
              <p className="py-16 text-center text-sm text-[var(--text-muted)]">{t('noResults')}</p>
            ) : (
              <div className="animate-fade-up grid gap-3 sm:grid-cols-2">
                {users.map((u) => {
                  const isMe = !!me && me.id === u.id
                  return (
                    <Link
                      key={u.id}
                      to={userPath(u.username)}
                      className={`group flex items-center gap-3 rounded-xl border bg-[var(--container)] p-3 transition-colors hover:bg-[var(--surface)] ${
                        isMe ? 'border-nonsprimary/40' : 'border-[var(--border-subtle)]'
                      }`}
                    >
                      <span className="h-11 w-11 flex-shrink-0 overflow-hidden rounded-full">
                        {u.avatarUrl ? (
                          <img src={u.avatarUrl} alt={u.name} loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <BoringAvatar size={44} name={`user-${u.id}`} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[var(--text)] group-hover:text-nonsprimary">{u.name}</span>
                        <span className="block truncate font-mono text-xs text-[var(--text-muted)]">@{u.username}</span>
                      </span>
                      {isMe && (
                        <span className="flex-shrink-0 rounded-full bg-nonsprimary/15 px-2.5 py-1 text-xs font-medium text-nonsprimary">
                          {t('thisIsYou')}
                        </span>
                      )}
                    </Link>
                  )
                })}
              </div>
            )
          ) : peopleMode ? (
            peopleLoading ? (
              <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="flex flex-col items-center gap-2">
                    <div className="aspect-square w-full animate-pulse rounded-full bg-[var(--surface)]" />
                  </div>
                ))}
              </div>
            ) : people.length === 0 ? (
              <p className="py-16 text-center text-sm text-[var(--text-muted)]">{t('noResults')}</p>
            ) : (
              <div className="animate-fade-up grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {people.map((p) => (
                  <Link key={p.uuid} to={`/p/${p.uuid}`} className="group flex flex-col items-center text-center">
                    <div className="aspect-square w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--container-2)] transition-colors group-hover:border-[var(--border)]">
                      {p.photoUrl ? (
                        <img src={p.photoUrl} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <BoringAvatar size={64} name={p.uuid || p.name} className="h-full w-full" />
                      )}
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs font-medium leading-snug text-[var(--text)] group-hover:text-nonsprimary">{p.name}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">{t('nTitles', { n: p.creditCount })}</p>
                  </Link>
                ))}
              </div>
            )
          ) : loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] animate-pulse rounded-[5px] bg-[var(--surface)]" />
              ))}
            </div>
          ) : importing ? (
            <div className="flex justify-center py-16">
              <InfinityLoader size={100} hint={t('searchingExternal')} />
            </div>
          ) : catalog.length === 0 ? (
            <p className="py-16 text-center text-sm text-[var(--text-muted)]">{t('noResults')}</p>
          ) : (
            <>
              {shown.length === 0 ? (
                <p className="py-16 text-center text-sm text-[var(--text-muted)]">{t('noResults')}</p>
              ) : (
                <div className="animate-fade-up grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {shown.map((it) => (
                    <CatalogCard
                      key={it.id}
                      item={it}
                      inLibrary={inLibrary(it)}
                      onAdd={isAuthenticated ? undefined : () => openLogin('shelf')}
                      shelfStatus={
                        isAuthenticated
                          ? { current: statusByKey.get(keyOf(it)) ?? null, onChange: (status) => handleStatusChange(it, status) }
                          : undefined
                      }
                    />
                  ))}
                </div>
              )}

              {!exhausted && (
                <div className="mt-8 flex justify-center">
                  <button
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-60"
                  >
                    {loadingMore && <span className="h-4 w-4 animate-spin rounded-full border-2 border-nonsprimary border-t-transparent" />}
                    {loadingMore ? t('searchingExternal') : t('searchLoadMore')}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      <FinishModal
        isOpen={!!finishItem}
        item={finishItem ? shelfItemOf(finishItem) : null}
        onClose={() => setFinishItem(null)}
        onFinished={() => {
          const it = finishItem!
          setFinishItem(null)
          setStatusByKey((prev) => new Map(prev).set(keyOf(it), 'done'))
        }}
      />
    </Layout>
  )
}
