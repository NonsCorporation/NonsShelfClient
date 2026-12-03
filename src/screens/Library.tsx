import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react'
import { useSearchParams, useNavigate, useParams, Link } from '@/lib/router'
import {
  IoOptionsOutline,
  IoGridOutline,
  IoListOutline,
  IoChevronDown,
  IoLibraryOutline,
  IoSearch,
  IoCloudUploadOutline,
  IoLayersOutline,
  IoExpandOutline,
  IoBookmarkOutline,
  IoTimeOutline,
  IoCheckmarkDoneOutline,
  IoCloseCircleOutline,
  IoHeartOutline,
  IoStar,
  IoChatbubbleOutline,
  IoFolderOutline,
  IoSettingsOutline,
  IoAdd,
  IoClose,
  IoCheckmark,
  IoDownloadOutline,
  IoBarcodeOutline,
  IoBookOutline,
  IoFilmOutline,
  IoTvOutline,
  IoCheckmarkCircleOutline,
  IoTrashOutline,
} from 'react-icons/io5'
import { BsSortDown, BsSortUp } from 'react-icons/bs'
import Layout from '../components/layout/Layout.tsx'
import MediaCard, { type ItemProgress } from '@/components/media/MediaCard'
import MediaModal from '@/components/media/MediaModal'
import ImportModal from '@/components/import-export/ImportModal'
import ScanIsbnModal from '@/components/media/ScanIsbnModal'
import ExportModal from '@/components/import-export/ExportModal'
import MediaDetailModal from '@/components/media/MediaDetailModal'
import FinishModal from '@/components/reading/FinishModal'
import CollectionSettingsModal from '@/components/media/CollectionSettingsModal'
import AddToCollectionModal from '@/components/media/AddToCollectionModal'
import DatePicker from '@/components/ui/DatePicker'
import PersonSelectFilter from '@/components/person/PersonSelectFilter'
import Pagination from '@/components/ui/Pagination'
import InfoTooltip from '@/components/ui/InfoTooltip'
import { libraryService } from '../services/libraryService.ts'
import type { LibrarySearchQuery } from '../services/libraryService.ts'
import { collectionService } from '../services/collectionService.ts'
import { fetchPublicProfile } from '../services/userService.ts'
import type { MediaItem, Collection, ShelfStatus } from '../types.ts'
import { useLanguage } from '../contexts/LanguageContext.tsx'
import { useAuth } from '../contexts/AuthContext.tsx'
import { useCollections } from '../contexts/CollectionContext.tsx'
import { useLists } from '../contexts/ListContext.tsx'

type ShelfKey = 'all' | 'wishlist' | 'active' | 'done' | 'dnf' | 'favorites'
type SortKey = 'added' | 'rating' | 'title' | 'year' | 'reviewed' | 'date_end' | 'activity'

// Maps this screen's SortKey onto searchLibrary's server-side sort — a
// straight passthrough except 'date_end' (this screen's "date finished"
// label for what the server calls 'finished'). 'reviewed' has no server
// equivalent (it's a two-level "reviewed first, then by date added" order
// the server can't express) and is never actually passed here — callers gate
// on canUseServerSearch, which excludes sort === 'reviewed' — but the switch
// stays total so this compiles without an unsafe cast.
function toServerSort(sort: SortKey): NonNullable<LibrarySearchQuery['sort']> {
  switch (sort) {
    case 'date_end':
      return 'finished'
    case 'reviewed':
      return 'added'
    default:
      return sort
  }
}

// ── Collection folder tree (sidebar) ────────────────────────────────────────

type ColNode = Collection & { children: ColNode[] }

// Builds a folder tree out of a flat collection list. A collection whose
// parent_id isn't present in `cols` (e.g. filtered out by a name search)
// surfaces as a root itself, rather than disappearing — the right behavior
// for search, where you want a flat "anything matching" result regardless of
// where it lives in the real hierarchy.
function buildCollectionTree(cols: Collection[]): ColNode[] {
  const byId = new Map<number, ColNode>()
  cols.forEach((c) => byId.set(c.id, { ...c, children: [] }))
  const roots: ColNode[] = []
  byId.forEach((node) => {
    const parent = node.parent_id != null ? byId.get(node.parent_id) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  })
  return roots
}

// The topmost ancestor of id within cols (id itself if it's already top-level
// or its parent chain is broken) — used to find which root row of the sidebar
// tree a nested active filter lives under, for the "Show all" overflow check.
function rootOf(cols: Collection[], id: number): number {
  const byId = new Map(cols.map((c) => [c.id, c]))
  let cur = byId.get(id)
  while (cur?.parent_id != null) {
    const parent = byId.get(cur.parent_id)
    if (!parent) break
    cur = parent
  }
  return cur ? cur.id : id
}

// Every ancestor id of id, nearest first, walked via parent_id — used to
// auto-expand a nested collection's containing folders when it becomes the
// active filter (e.g. landing on a bookmarked ?collection=<nested id> URL).
function ancestorIds(cols: Collection[], id: number): number[] {
  const byId = new Map(cols.map((c) => [c.id, c]))
  const out: number[] = []
  let cur = byId.get(id)?.parent_id ?? null
  while (cur != null) {
    out.push(cur)
    cur = byId.get(cur)?.parent_id ?? null
  }
  return out
}

interface CollectionTreeRowProps {
  node: ColNode
  depth: number
  activeId: number | null
  readOnly: boolean
  collapsedIds: Set<number>
  onToggleCollapse: (id: number) => void
  onSelect: (id: number) => void
  onSettings: (col: Collection) => void
  onCreateUnder: (id: number) => void
  creatingUnder: number | 'root' | null
  newColName: string
  setNewColName: (v: string) => void
  newColInputRef: React.RefObject<HTMLInputElement | null>
  onCommitCreate: () => void
  onCancelCreate: () => void
  t: (key: string) => string
}

// One row of the desktop sidebar's collection tree, recursing into its own
// children. Depth controls indentation; a folder's "+"/gear actions only
// reveal on hover (this is a desktop-only, hover-capable surface).
function CollectionTreeRow({
  node, depth, activeId, readOnly, collapsedIds, onToggleCollapse, onSelect,
  onSettings, onCreateUnder, creatingUnder, newColName, setNewColName,
  newColInputRef, onCommitCreate, onCancelCreate, t,
}: CollectionTreeRowProps) {
  const active = activeId === node.id
  const hasChildren = node.children.length > 0
  const collapsed = collapsedIds.has(node.id)
  const indent = depth * 14
  return (
    <>
      <div className="group flex items-center gap-0.5" style={{ paddingLeft: indent }}>
        <button
          onClick={() => hasChildren && onToggleCollapse(node.id)}
          className={`flex h-5 w-3.5 flex-shrink-0 items-center justify-center text-[var(--text-muted)] ${hasChildren ? 'hover:text-[var(--text)]' : 'invisible'}`}
        >
          {hasChildren && <IoChevronDown className={`h-3 w-3 transition-transform ${collapsed ? '-rotate-90' : ''}`} />}
        </button>
        <button
          onClick={() => onSelect(node.id)}
          className="group/col relative flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors duration-200 hover:bg-[var(--surface-hover)]"
        >
          <span
            className={`absolute inset-0 origin-center rounded-lg bg-[var(--surface-active)] transition-all duration-200 ease-out ${
              active ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
            }`}
          />
          <IoFolderOutline className={`relative h-3.5 w-3.5 flex-shrink-0 transition-colors duration-200 ${active ? 'text-[var(--text)]' : 'text-[var(--text-muted)] group-hover/col:text-[var(--text)]'}`} />
          <span className={`relative min-w-0 truncate transition-colors duration-200 ${active ? 'font-medium text-[var(--text)]' : 'text-[var(--text-muted)] group-hover/col:text-[var(--text)]'}`}>{node.name}</span>
          <span className="relative ml-auto flex-shrink-0 text-[11px] text-[var(--text-muted)]">{node.count}</span>
        </button>
        {/* Rename / move / delete / new subcollection — own collections only. */}
        {!readOnly && (
          <>
            <button
              onClick={() => onCreateUnder(node.id)}
              title={t('newSubcollection') || 'New subcollection'}
              className="flex-shrink-0 rounded-lg p-1.5 text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--surface-hover)] hover:text-[var(--text)] group-hover:opacity-100"
            >
              <IoAdd className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => onSettings(node)}
              title={`${t('settings') || 'Settings'}: ${node.name}`}
              className="flex-shrink-0 rounded-lg p-1.5 text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--surface-hover)] hover:text-[var(--text)] group-hover:opacity-100"
            >
              <IoSettingsOutline className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>

      {!readOnly && creatingUnder === node.id && (
        <div className="mt-0.5 flex items-center gap-1" style={{ paddingLeft: indent + 22 }}>
          <input
            ref={newColInputRef}
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommitCreate()
              if (e.key === 'Escape') onCancelCreate()
            }}
            onBlur={() => { if (!newColName.trim()) onCancelCreate() }}
            placeholder={t('collectionName') || 'Name…'}
            className="h-7 min-w-0 flex-1 rounded-md border border-[var(--primary-ring)] bg-[var(--input)] px-2 text-xs text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none"
          />
          <button onClick={onCommitCreate} className="flex-shrink-0 text-nonsprimary hover:opacity-70">
            <IoCheckmark className="h-3.5 w-3.5" />
          </button>
          <button onClick={onCancelCreate} className="flex-shrink-0 text-[var(--text-muted)] hover:opacity-70">
            <IoClose className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {hasChildren && !collapsed && node.children.map((child) => (
        <CollectionTreeRow
          key={child.id}
          node={child}
          depth={depth + 1}
          activeId={activeId}
          readOnly={readOnly}
          collapsedIds={collapsedIds}
          onToggleCollapse={onToggleCollapse}
          onSelect={onSelect}
          onSettings={onSettings}
          onCreateUnder={onCreateUnder}
          creatingUnder={creatingUnder}
          newColName={newColName}
          setNewColName={setNewColName}
          newColInputRef={newColInputRef}
          onCommitCreate={onCommitCreate}
          onCancelCreate={onCancelCreate}
          t={t}
        />
      ))}
    </>
  )
}

export default function LibraryScreen() {
  const { t } = useLanguage()
  const { user: authUser, loading: authLoading } = useAuth()
  const { collections, createCollection } = useCollections()
  const { lists, createList } = useLists()
  // The expanded all-lists page for the signed-in user.
  const listsPageHref = authUser ? `/lists?by=${encodeURIComponent(authUser.username)}` : '/lists'
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const shelf = (params.get('shelf') as ShelfKey) || 'all'
  const collectionFilter = params.get('collection') ? Number(params.get('collection')) : null

  // Sidebar collection management state.
  const [settingsCol, setSettingsCol] = useState<Collection | null>(null)
  const [showAddToCol, setShowAddToCol] = useState(false)
  // 'root' = creating a new top-level collection; a number = creating a
  // subcollection nested under that collection's id; null = not creating.
  const [creatingUnder, setCreatingUnder] = useState<number | 'root' | null>(null)
  const [newColName, setNewColName] = useState('')
  const newColInputRef = useRef<HTMLInputElement>(null)
  // Past this many top-level folders, the desktop sidebar collapses the rest
  // behind "Show all" (nested children don't count against the cap — they
  // only show once their parent is expanded).
  const COLLECTIONS_COLLAPSE_AT = 6
  const [collectionsExpanded, setCollectionsExpanded] = useState(false)
  // Folder ids whose children are hidden in the desktop sidebar tree.
  const [collapsedColIds, setCollapsedColIds] = useState<Set<number>>(new Set())

  // Sidebar curated-list creation state (editing a list happens on its own
  // /list/<uuid> page, not here — see ListDetail.tsx).
  const [creatingList, setCreatingList] = useState(false)
  const [newListTitle, setNewListTitle] = useState('')
  const newListInputRef = useRef<HTMLInputElement>(null)

  // Sidebar collections/lists name filter — collapsed behind a search icon
  // since most libraries only have a handful, but some have many.
  const [colSearchOpen, setColSearchOpen] = useState(false)
  const [colSearchQuery, setColSearchQuery] = useState('')
  const colSearchInputRef = useRef<HTMLInputElement>(null)

  // /u/<username>/library opens another user's library read-only (the "open
  // full library" button on a profile links here) — a real route segment, not
  // a search param, so switching from one user's library straight to another's
  // (or to your own) reliably remounts/refetches instead of risking a stale
  // useSearchParams() value from Next's client-side navigation cache. Same
  // pattern as Profile.tsx's routeId. Viewing your own username — or plain
  // /library — is your normal, editable library.
  const { id: routeUser } = useParams<{ id?: string }>()
  const userParam = (routeUser ?? '').trim()
  const readOnly = !!userParam && !!authUser && userParam !== authUser.username && userParam !== authUser.uuid
  const [ownerName, setOwnerName] = useState('')
  const [notFound, setNotFound] = useState(false)
  // Numeric id of the library's owner when viewing someone else's (resolved from the profile).
  const [ownerId, setOwnerId] = useState<number | null>(null)
  // Another user's collections (read-only, view/filter only — no create/rename/
  // delete). Empty when their shelf is private or they have none.
  const [otherCollections, setOtherCollections] = useState<Collection[]>([])
  const visibleCollections = readOnly ? otherCollections : collections
  const colSearchNeedle = colSearchQuery.trim().toLowerCase()
  const filteredCollections = colSearchNeedle
    ? visibleCollections.filter((c) => c.name.toLowerCase().includes(colSearchNeedle))
    : visibleCollections
  const filteredLists = colSearchNeedle
    ? lists.filter((l) => l.title.toLowerCase().includes(colSearchNeedle))
    : lists

  // Desktop sidebar folder tree, built from the (possibly name-filtered) flat
  // list. Past COLLECTIONS_COLLAPSE_AT top-level folders, hide the rest
  // behind "Show all" — unless actively searching, or the URL-selected
  // collection lives under a root that would otherwise be hidden.
  const collectionTree = useMemo(() => buildCollectionTree(filteredCollections), [filteredCollections])
  const collectionsOverflow = collectionTree.length > COLLECTIONS_COLLAPSE_AT
  const activeRootId = collectionFilter !== null ? rootOf(filteredCollections, collectionFilter) : null
  const activeCollectionHidden =
    collectionsOverflow &&
    activeRootId !== null &&
    collectionTree.findIndex((r) => r.id === activeRootId) >= COLLECTIONS_COLLAPSE_AT
  const showAllCollections = collectionsExpanded || !!colSearchNeedle || activeCollectionHidden
  const displayedCollectionTree =
    collectionsOverflow && !showAllCollections ? collectionTree.slice(0, COLLECTIONS_COLLAPSE_AT) : collectionTree

  // Auto-expand a nested active filter's containing folders, so landing on a
  // bookmarked ?collection=<nested id> URL reveals it instead of leaving it
  // hidden under a collapsed parent.
  useEffect(() => {
    if (collectionFilter === null) return
    const ancestors = ancestorIds(collections, collectionFilter)
    if (ancestors.length === 0) return
    setCollapsedColIds((prev) => {
      let changed = false
      const next = new Set(prev)
      for (const id of ancestors) {
        if (next.delete(id)) changed = true
      }
      return changed ? next : prev
    })
  }, [collectionFilter, collections])

  // Local search — filters the user's own library. The global top-bar search
  // goes to Discover and searches the whole catalog instead. Debounced before
  // it reaches the server (see canUseServerSearch below) so typing doesn't
  // fire a request per keystroke; the input itself still tracks every
  // keystroke immediately via `query`.
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const mobileSearchInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query.trim()), 300)
    return () => clearTimeout(id)
  }, [query])

  const [items, setItems] = useState<MediaItem[]>([])
  // Total match count from the server when canUseServerSearch is active (see
  // below) — items then holds just the current page, not the whole library,
  // so pagination/stats can't be derived from items.length any more.
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [progressMap, setProgressMap] = useState<Map<string, ItemProgress>>(new Map())

  const typeFilter = (params.get('type') as 'all' | 'book' | 'movie' | 'series') || 'all'
  const sort = (params.get('sort') as SortKey) || 'activity'
  const sortDir = (params.get('dir') as 'asc' | 'desc') || 'desc'
  const page = Math.max(1, Number(params.get('page') || '1'))
  const PAGE_SIZE = 25
  const [view, setViewState] = useState<'grid' | 'list'>(() =>
    typeof window === 'undefined' ? 'grid' : (localStorage.getItem('library.view') as 'grid' | 'list') || 'grid',
  )
  const setView = (v: 'grid' | 'list') => {
    setViewState(v)
    if (typeof window !== 'undefined') localStorage.setItem('library.view', v)
  }

  const [showExport, setShowExport] = useState(false)
  const [showFilterMenu, setShowFilterMenu] = useState(false)
  const [showSortMenu, setShowSortMenu] = useState(false)
  const [genreFilter, setGenreFilter] = useState('')
  const [yearFilter, setYearFilter] = useState('')
  const [authorFilter, setAuthorFilter] = useState('')
  const [directorFilter, setDirectorFilter] = useState('')
  const [actorFilter, setActorFilter] = useState('')
  const hasRating = params.get('rated') === '1'
  const hasReview = params.get('reviewed') === '1'
  const [addedFrom, setAddedFrom] = useState('')
  const [addedTo, setAddedTo] = useState('')
  const [finishedFrom, setFinishedFrom] = useState('')
  const [finishedTo, setFinishedTo] = useState('')
  // Comparison vs the viewer's own shelf, only when browsing another user's library.
  const [compareFilter, setCompareFilter] = useState<'all' | 'shared' | 'onlyTheirs'>('all')
  // My own ratings, fetched once and reused as pages of someone else's library load.
  const myRatingsRef = useRef<Promise<Map<string, number>> | null>(null)
  const [myByMediaId, setMyByMediaId] = useState<Map<string, { status?: MediaItem['status']; rating?: number }>>(new Map())
  // The item currently going through the "already read/watched" finish flow,
  // triggered from the comparison chip's status picker (see handleMyStatusChange).
  const [finishItem, setFinishItem] = useState<MediaItem | null>(null)

  const [showForm, setShowForm] = useState<null | 'book' | 'movie'>(null)
  const [showImport, setShowImport] = useState(false)
  const [showScan, setShowScan] = useState(false)
  const [detailItem, setDetailItem] = useState<MediaItem | null>(null)

  // Batch edit: a selection mode where each card becomes a checkbox and a
  // bottom action bar moves every selected item to another shelf at once
  // (own library only). selectedIds holds media ids; batchBusy disables the
  // bar while a bulk action is in flight. Bumping reloadKey re-runs whichever
  // fetch effect currently owns the list, so the grid reflects the moves.
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [batchBusy, setBatchBusy] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  // Whether the current filters can be pushed down to searchLibrary() (real
  // server-side filter/sort/pagination) instead of the old getItems() (fetch
  // everything, filter/sort/paginate client-side). Excludes:
  //  - genre/year/author/director/actor/date-range text filters — the server
  //    doesn't understand any of these yet.
  //  - sort === 'reviewed' — a two-level order ("reviewed first, then by date
  //    added") the server can't express.
  //  - shelf === 'favorites' — favorites is a separate resource, not
  //    filterable via /api/shelf.
  //  - readOnly (viewing someone else's library) with a collection filter (the
  //    public shelf endpoint ignores collection_id) or the "compare vs mine"
  //    filter (needs my whole shelf to tell what's shared) — those keep the
  //    full-fetch behavior. Plain browsing of someone's library is paged on the
  //    server like your own, with my status/rating fetched only for the page.
  // hasRating/hasReview are deliberately NOT in this list — the server
  // supports rated_only/reviewed_only directly, unlike the filters above.
  const hasUnsupportedFilter = !!(
    genreFilter || yearFilter || authorFilter || directorFilter || actorFilter ||
    addedFrom || addedTo || finishedFrom || finishedTo
  )
  const canUseServerSearch =
    !hasUnsupportedFilter && shelf !== 'favorites' && sort !== 'reviewed' &&
    !(readOnly && (collectionFilter !== null || compareFilter !== 'all'))

  // Someone else's profile (name, id) and public collections — needed by both
  // the paged and the full-fetch paths below, and cheap, so loaded once per user.
  useEffect(() => {
    if (authLoading || !readOnly) return
    let cancelled = false
    ;(async () => {
      setOwnerId(null)
      const p = await fetchPublicProfile(userParam)
      if (cancelled) return
      if (!p) {
        setNotFound(true)
        setLoading(false)
        return
      }
      setNotFound(false)
      setOwnerName(p.name || p.username)
      setOwnerId(p.id)
      const theirCollections = await collectionService.getUserCollections(p.id)
      if (!cancelled) setOtherCollections(theirCollections)
    })()
    return () => {
      cancelled = true
    }
  }, [authLoading, readOnly, userParam])

  // Full-fetch path: the signed-in user's own library when it can't be
  // server-searched (see canUseServerSearch above), or someone else's with a
  // collection / "compare" filter on (which needs the whole shelf).
  useEffect(() => {
    if (authLoading) return // wait so self-vs-other is decided correctly
    if (canUseServerSearch) return // the server-search effect below owns this case
    if (readOnly && ownerId === null) return // profile still loading
    let cancelled = false
    // Wrapped in an IIFE, not called directly: react-hooks/set-state-in-effect
    // flags a setState-triggering call made straight from the effect body.
    ;(() => {
      setLoading(true)
    })()

    async function load() {
      if (readOnly) {
        // Their library + my own library (for the per-item shelf comparison).
        const [theirs, mine] = await Promise.all([
          libraryService.getUserItems(ownerId!),
          libraryService.getItems(),
        ])
        if (cancelled) return
        setMyByMediaId(new Map(mine.map((m) => [m.id, { status: m.status, rating: m.rating }])))
        setItems(theirs)
        setTotal(theirs.length)
      } else {
        setOwnerName('')
        setMyByMediaId(new Map())
        setOtherCollections([])
        const its = await libraryService.getItems()
        if (cancelled) return
        setItems(its)
        setTotal(its.length)
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => {
      cancelled = true
    }
  }, [authLoading, readOnly, ownerId, canUseServerSearch, reloadKey])

  // Server-search path: one page of a library (the signed-in user's own, or
  // someone else's public one), only server-supported filters active. Refetches the current page whenever any of
  // them change (including `page` itself, driving Pagination's clicks) — a
  // narrower dependency list than the effect above on purpose, so tweaking an
  // unsupported filter (which forces the *other* effect's full fetch instead)
  // doesn't also trigger a redundant page fetch here.
  useEffect(() => {
    if (authLoading || !canUseServerSearch) return
    if (readOnly && ownerId === null) return // profile still loading
    let cancelled = false
    // Wrapped in the same async IIFE (not a separate sync call), so
    // react-hooks/set-state-in-effect doesn't see a setState call made
    // straight from the effect body.
    ;(async () => {
      setLoading(true)
      const result = await libraryService.searchLibrary({
        status: shelf === 'all' ? undefined : shelf,
        type: typeFilter === 'all' ? undefined : typeFilter,
        collectionId: collectionFilter ?? undefined,
        query: debouncedQuery || undefined,
        ratedOnly: hasRating,
        reviewedOnly: hasReview,
        sort: toServerSort(sort),
        dir: sortDir,
        page: page - 1,
        perPage: PAGE_SIZE,
      }, readOnly ? ownerId! : undefined)
      if (cancelled) return
      if (readOnly) {
        // My shelf status / rating for just the items on this page.
        if (!myRatingsRef.current) myRatingsRef.current = libraryService.getMyRatings()
        const [statuses, ratings] = await Promise.all([
          libraryService.getStatuses(result.items.map((it) => it.id)),
          myRatingsRef.current,
        ])
        if (cancelled) return
        setMyByMediaId(new Map([...statuses].map(([id, status]) => [id, { status, rating: ratings.get(id) }])))
      } else {
        setOwnerName('')
        setMyByMediaId(new Map())
      }
      setItems(result.items)
      setTotal(result.total)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [
    authLoading, readOnly, ownerId, canUseServerSearch, shelf, typeFilter, collectionFilter,
    debouncedQuery, hasRating, hasReview, sort, sortDir, page, reloadKey,
  ])

  // Open the add modal when arrived here via the global "Add" action (?add=book|movie).
  useEffect(() => {
    if (readOnly) return
    const add = params.get('add')
    if (add === 'book' || add === 'movie') {
      setShowForm(add)
      const next = new URLSearchParams(params)
      next.delete('add')
      setParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  // Header stats always reflect the whole library, not the current filter
  // view. When canUseServerSearch is active, `items` only holds the current
  // page — clientStats (computed from `items`) would be wrong there, so
  // libStats is fetched separately via cheap total-only counts instead
  // (countLibrary), refreshed once per sign-in rather than per filter change.
  // In fallback mode `items` already holds the whole library, so clientStats
  // stays correct and libStats is simply unused.
  const [libStats, setLibStats] = useState<{ total: number; books: number; movies: number; avg: string; done: number } | null>(null)
  const loadStats = useCallback(async (userId?: number) => {
    const [total, books, movies, done, avg] = await Promise.all([
      libraryService.countLibrary({}, userId),
      libraryService.countLibrary({ type: 'book' }, userId),
      libraryService.countLibrary({ type: 'movie' }, userId),
      libraryService.countLibrary({ status: 'done' }, userId),
      userId
        ? libraryService.getRatingAverage(userId).then((r) => (r.count > 0 ? (r.average / 2).toFixed(1) : '—'))
        : libraryService.averageOwnRating(),
    ])
    setLibStats({ total, books, movies, avg, done })
  }, [])

  useEffect(() => {
    if (authLoading) return
    if (readOnly && ownerId === null) return
    // Wrapped in an IIFE, not called directly: react-hooks/set-state-in-effect
    // flags a setState-triggering call made straight from the effect body.
    ;(async () => {
      setLibStats(null)
      await loadStats(readOnly ? ownerId ?? undefined : undefined)
    })()
  }, [authLoading, readOnly, ownerId, loadStats, reloadKey])

  const clientStats = useMemo(() => {
    const rated = items.filter((it) => typeof it.rating === 'number' && it.rating > 0)
    const avg = rated.length ? rated.reduce((s, it) => s + (it.rating || 0), 0) / rated.length / 2 : 0
    return {
      total: items.length,
      books: items.filter((it) => it.type === 'book').length,
      movies: items.filter((it) => it.type === 'movie').length,
      avg: avg ? avg.toFixed(1) : '—',
      done: items.filter((it) => it.status === 'done').length,
    }
  }, [items])
  const stats = canUseServerSearch ? (libStats ?? clientStats) : clientStats

  const filtered = useMemo(() => {
    const list = items.filter((it) => {
      if (shelf === 'favorites' && !it.favorite) return false
      if (shelf !== 'all' && shelf !== 'favorites' && (it.status ?? 'wishlist') !== shelf) return false
      if (collectionFilter !== null && !it.collectionIds?.includes(collectionFilter)) return false
      if (typeFilter !== 'all' && it.type !== typeFilter) return false

      const q = query.trim().toLowerCase()
      if (q && !(it.title.toLowerCase().includes(q) || it.author.toLowerCase().includes(q))) return false

      const yF = yearFilter.trim()
      if (yF && (!it.year || it.year.toString() !== yF)) return false

      const gF = genreFilter.trim().toLowerCase()
      if (gF) {
        if (!it.genre) return false
        const g = Array.isArray(it.genre) ? it.genre.join(',').toLowerCase() : it.genre.toLowerCase()
        if (!g.includes(gF)) return false
      }

      // Per-type unique filters: author for books, director/actor for screen media.
      if (it.type === 'book') {
        const auF = authorFilter.trim().toLowerCase()
        if (auF && !it.author.toLowerCase().includes(auF)) return false
      } else {
        const dF = directorFilter.trim().toLowerCase()
        if (dF && (!it.director || !it.director.toLowerCase().includes(dF))) return false
        const aF = actorFilter.trim().toLowerCase()
        if (aF && (!it.actors || !it.actors.some((a) => a.toLowerCase().includes(aF)))) return false
      }

      // Rating / review presence.
      if (hasRating && !(typeof it.rating === 'number' && it.rating > 0)) return false
      if (hasReview && !it.review?.trim()) return false

      // Date added range (it.dateAdded is an ISO string; compare by date prefix).
      if (addedFrom && (it.dateAdded ?? '').slice(0, 10) < addedFrom) return false
      if (addedTo && (it.dateAdded ?? '').slice(0, 10) > addedTo) return false

      // Date finished range (it.finishedAt is an ISO string; compare by date
      // prefix). An item with no finish date never matches either bound.
      if (finishedFrom || finishedTo) {
        const fd = (it.finishedAt ?? '').slice(0, 10)
        if (!fd) return false
        if (finishedFrom && fd < finishedFrom) return false
        if (finishedTo && fd > finishedTo) return false
      }

      // Comparison vs the viewer's own shelf (read-only other-user libraries).
      if (readOnly && compareFilter !== 'all') {
        const mine = myByMediaId.has(it.id)
        if (compareFilter === 'shared' && !mine) return false
        if (compareFilter === 'onlyTheirs' && mine) return false
      }
      return true
    })

    const sorted = [...list]
    switch (sort) {
      case 'rating':
        sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        break
      case 'title':
        sorted.sort((a, b) => a.title.localeCompare(b.title))
        break
      case 'year':
        sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
        break
      case 'reviewed': {
        // Reviewed items first, then by most recently added.
        const has = (it: MediaItem) => (it.review?.trim() ? 1 : 0)
        sorted.sort((a, b) => has(b) - has(a) || (b.dateAdded ?? '').localeCompare(a.dateAdded ?? ''))
        break
      }
      case 'activity': {
        // Client-side fallback only (readOnly/unsupported-filter paths) — the
        // server-search path (canUseServerSearch) sorts by this in SQL
        // instead. lastActivityAt is server-computed (see LastActivityDates);
        // fall back to dateAdded for the rare item missing it.
        const lastActivity = (it: MediaItem) => it.lastActivityAt ?? it.dateAdded ?? ''
        sorted.sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)))
        break
      }
      case 'date_end': {
        // Most recently finished first; items without a finished date fall to the bottom.
        sorted.sort((a, b) => {
          const aDate = a.finishedAt ?? ''
          const bDate = b.finishedAt ?? ''
          if (!aDate && !bDate) return 0
          if (!aDate) return 1
          if (!bDate) return -1
          return bDate.localeCompare(aDate)
        })
        break
      }
      default:
        sorted.sort((a, b) => (b.dateAdded ?? '').localeCompare(a.dateAdded ?? ''))
    }
    if (sortDir === 'asc') sorted.reverse()
    return sorted
  }, [
    items, shelf, collectionFilter, typeFilter, query, yearFilter, genreFilter, authorFilter, directorFilter,
    actorFilter, sort, sortDir, hasRating, hasReview, addedFrom, addedTo, finishedFrom, finishedTo,
    readOnly, compareFilter, myByMediaId,
  ])

  const hasAdvanced = !!(
    genreFilter || yearFilter || authorFilter || directorFilter || actorFilter ||
    hasRating || hasReview || addedFrom || addedTo || finishedFrom || finishedTo
  )

  // Distinct people already in this library, for the author/director filter
  // pickers — the filter only ever needs to suggest names that can actually
  // match something, and this needs no server search (or the librarian-only
  // /api/people search endpoint a regular user can't call).
  const authorOptions = useMemo(() => {
    const seen = new Map<string, { name: string; makerUuid?: string }>()
    for (const it of items) {
      if (it.type !== 'book' || !it.author?.trim()) continue
      if (!seen.has(it.author)) seen.set(it.author, { name: it.author, makerUuid: it.makerUuid })
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [items])
  const directorOptions = useMemo(() => {
    const seen = new Map<string, { name: string; makerUuid?: string }>()
    for (const it of items) {
      if (it.type === 'book' || !it.director?.trim()) continue
      if (!seen.has(it.director)) seen.set(it.director, { name: it.director, makerUuid: it.makerUuid })
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [items])

  const filterInput =
    'h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]'

  async function handleSave(data: Partial<MediaItem>) {
    const newItem = await libraryService.addItem(data as Omit<MediaItem, 'id'>)
    setItems((s) => [newItem, ...s])
    setShowForm(null)
  }

  // Comparison view (another user's library): let the viewer manage their own
  // shelf entry for `item` without leaving the page. `item` here is *their*
  // object, but its id is the shared catalog id, so these calls act on the
  // signed-in viewer's own shelf via the usual authed endpoints.
  async function handleMyStatusChange(item: MediaItem, status: ShelfStatus) {
    // "Finished" gets the full rate/review/dates flow (same as everywhere
    // else "already read/watched" is picked) instead of an immediate silent
    // status flip.
    if (status === 'done') {
      setFinishItem(item)
      return
    }
    const updated = await libraryService.updateItem(item.id, { status })
    myRatingsRef.current = null
    setMyByMediaId((prev) => new Map(prev).set(item.id, { status: updated.status, rating: updated.rating }))
  }
  async function handleMyRemove(item: MediaItem) {
    await libraryService.deleteItem(item.id)
    myRatingsRef.current = null
    setMyByMediaId((prev) => {
      const next = new Map(prev)
      next.delete(item.id)
      return next
    })
  }

  const shelfTitle =
    shelf === 'all'
      ? t('library')
      : shelf === 'favorites'
        ? t('favorites')
        : shelf === 'wishlist'
          ? t('shelfWishlist')
          : shelf === 'active'
            ? t('shelfActive')
            : shelf === 'dnf'
              ? t('shelfDNF')
              : t('shelfDone')

  // The active collection, when filtering by one — shown next to the shelf
  // title as "in 📁 CollectionName".
  const activeCollection = collectionFilter !== null ? collections.find((c) => c.id === collectionFilter) ?? null : null

  const sortLabels: Record<SortKey, string> = {
    added: t('sortAdded'),
    rating: t('sortRating'),
    reviewed: t('sortReviewed'),
    title: t('sortTitle'),
    year: t('sortYear'),
    date_end: t('sortDateEnd'),
    activity: t('sortActivity'),
  }

  // In server-search mode, `items` (and so `filtered`, which just re-applies
  // the same already-server-applied filters — a no-op there) already holds
  // just the current page, so it's used directly instead of being sliced
  // again, and totalPages comes from the server's `total` rather than
  // filtered.length (which would only ever be a page's worth, not the whole
  // match count).
  const totalPages = canUseServerSearch ? Math.max(1, Math.ceil(total / PAGE_SIZE)) : Math.ceil(filtered.length / PAGE_SIZE)
  const paged = canUseServerSearch ? filtered : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  // Fetch progress for the active items on the visible page (not the whole library) and build a label map for MediaCard badges.
  useEffect(() => {
    const active = paged.filter((it) => it.status === 'active' && (it.type === 'book' || it.type === 'series'))
    if (active.length === 0) { setProgressMap(new Map()); return }
    let cancelled = false
    Promise.all(
      active.map(async (it): Promise<[string, ItemProgress | null]> => {
        try {
          if (it.type === 'book') {
            const rows = await libraryService.getProgress(it.id)
            const page = rows[0]?.page ?? 0
            if (!page) return [it.id, null]
            const total = it.pages ?? 0
            const pct = total > 0 ? Math.min(100, Math.round((page / total) * 100)) : rows[0]?.progress_pct ?? 0
            return [it.id, { label: total > 0 ? `page ${page}/${total}` : `page ${page}`, pct }]
          } else {
            const { watched, total } = await libraryService.getEpisodeStats(it.id)
            if (!watched) return [it.id, null]
            const pct = total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : 0
            return [it.id, { label: total > 0 ? `ep ${watched}/${total}` : `ep ${watched}`, pct }]
          }
        } catch {
          return [it.id, null]
        }
      }),
    ).then((results) => {
      if (cancelled) return
      const map = new Map<string, ItemProgress>()
      for (const [id, prog] of results) if (prog) map.set(id, prog)
      setProgressMap(map)
    })
    return () => { cancelled = true }
  }, [paged])


  // ── Batch edit ─────────────────────────────────────────────────────────
  const toggleSelect = (item: MediaItem) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(item.id)) next.delete(item.id)
      else next.add(item.id)
      return next
    })
  }
  // Select/clear every item on the current page (what's actually visible).
  const pageIds = paged.map((it) => it.id)
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id))
  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allPageSelected) pageIds.forEach((id) => next.delete(id))
      else pageIds.forEach((id) => next.add(id))
      return next
    })
  }
  const exitSelect = () => {
    setSelectMode(false)
    setSelectedIds(new Set())
  }
  // Apply a bulk move (or removal) to the selected items, then refresh the
  // list + header stats and leave select mode. Each status keeps its own
  // side-effects server-side (done → finish date, dnf → abandon date, …);
  // see libraryService.bulkSetStatus.
  const applyBatch = async (action: ShelfStatus | 'remove') => {
    const ids = [...selectedIds]
    if (ids.length === 0) return
    if (action === 'remove' && !window.confirm(t('batchRemoveConfirm', { n: ids.length }))) return
    setBatchBusy(true)
    try {
      if (action === 'remove') await libraryService.bulkRemove(ids)
      else await libraryService.bulkSetStatus(ids, action)
      exitSelect()
      setReloadKey((k) => k + 1)
    } finally {
      setBatchBusy(false)
    }
  }
  const batchActions: { key: ShelfStatus | 'remove'; label: string; icon: typeof IoCheckmarkDoneOutline; color?: string; danger?: boolean }[] = [
    { key: 'done', label: t('batchMarkFinished'), icon: IoCheckmarkDoneOutline, color: '#3ec98a' },
    { key: 'dnf', label: t('batchMarkDNF'), icon: IoCloseCircleOutline, color: '#647da3' },
    { key: 'active', label: t('batchMarkReading'), icon: IoTimeOutline, color: '#f5a623' },
    { key: 'wishlist', label: t('batchMarkWishlist'), icon: IoBookmarkOutline, color: '#6768ab' },
    { key: 'remove', label: t('batchRemove'), icon: IoTrashOutline, danger: true },
  ]

  const statCards = [
    { label: t('statTotal'), value: stats.total },
    { label: t('statBooks'), value: stats.books },
    { label: t('statMovies'), value: stats.movies },
    { label: t('statAvg'), value: stats.avg },
    { label: t('statFinished'), value: stats.done },
  ]

  // After any collection settings mutation: clear filter if the target collection
  // was deleted/moved-from, then re-fetch items to reflect updated collectionIds.
  const handleSettingsDone = async () => {
    if (settingsCol !== null && collectionFilter === settingsCol.id) {
      setCollectionParam(null)
    }
    const its = await libraryService.getItems()
    setItems(its)
  }

  // Sidebar collection helpers
  const commitCreate = async () => {
    const name = newColName.trim()
    const parentId = typeof creatingUnder === 'number' ? creatingUnder : null
    if (name) await createCollection(name, parentId)
    setNewColName('')
    setCreatingUnder(null)
  }
  const cancelCreate = () => {
    setCreatingUnder(null)
    setNewColName('')
  }
  // Starts the inline "new collection" input, either at the top level ('root')
  // or nested under a given collection's id — expanding that folder first if
  // it was collapsed, so the new input row is actually visible.
  const startCreateUnder = (parent: number | 'root') => {
    if (typeof parent === 'number') {
      setCollapsedColIds((prev) => {
        if (!prev.has(parent)) return prev
        const next = new Set(prev)
        next.delete(parent)
        return next
      })
    }
    setCreatingUnder(parent)
    setTimeout(() => newColInputRef.current?.focus(), 30)
  }
  const toggleCollapse = (id: number) => {
    setCollapsedColIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  // Sidebar list helpers — creates the list then jumps straight to its detail
  // page, where the title/description/items are actually managed.
  const commitCreateList = async () => {
    const title = newListTitle.trim()
    setNewListTitle('')
    setCreatingList(false)
    if (!title) return
    const l = await createList(title)
    navigate(`/list/${l.uuid || l.id}`)
  }
  const setShelfParam = (key: ShelfKey) => {
    const next = new URLSearchParams(params)
    if (key === 'all') next.delete('shelf')
    else next.set('shelf', key)
    next.delete('page')
    setParams(next, { replace: true })
  }
  const setTypeFilterParam = (t: 'all' | 'book' | 'movie' | 'series') => {
    const next = new URLSearchParams(params)
    if (t === 'all') next.delete('type')
    else next.set('type', t)
    next.delete('page')
    setParams(next, { replace: true })
  }
  const toggleRatedParam = () => {
    const next = new URLSearchParams(params)
    if (hasRating) next.delete('rated')
    else next.set('rated', '1')
    next.delete('page')
    setParams(next, { replace: true })
  }
  const toggleReviewedParam = () => {
    const next = new URLSearchParams(params)
    if (hasReview) next.delete('reviewed')
    else next.set('reviewed', '1')
    next.delete('page')
    setParams(next, { replace: true })
  }
  const setCollectionParam = (id: number | null) => {
    const next = new URLSearchParams(params)
    if (id == null) next.delete('collection')
    else next.set('collection', String(id))
    next.delete('page')
    setParams(next, { replace: true })
  }
  const setSortParam = (k: SortKey) => {
    const next = new URLSearchParams(params)
    if (k === 'activity') next.delete('sort')
    else next.set('sort', k)
    next.delete('page')
    setParams(next, { replace: true })
  }
  const toggleDir = () => {
    const next = new URLSearchParams(params)
    if (sortDir === 'desc') next.set('dir', 'asc')
    else next.delete('dir')
    next.delete('page')
    setParams(next, { replace: true })
  }
  const setPage = useCallback((p: number) => {
    const next = new URLSearchParams(params)
    if (p === 1) next.delete('page')
    else next.set('page', String(p))
    setParams(next, { replace: true })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [params, setParams])

  // Reset to page 1 whenever local filter states change (sort/shelf/collection
  // already reset page inside their URL-param setters). Compares against the
  // *previous values*, not just "have I run before": React 18 Strict Mode
  // (Next's dev server) invokes a fresh mount's effects twice with no render
  // in between, so a simple "skip the first run" flag still fires on the
  // second of those two invocations and strips a page param that was just
  // correctly restored (e.g. by browser back to /library?page=3). Comparing
  // values makes this idempotent regardless of how many times it's invoked
  // for the same underlying filters.
  const prevFiltersRef = useRef({
    query, genreFilter, yearFilter, authorFilter, directorFilter,
    actorFilter, addedFrom, addedTo, finishedFrom, finishedTo, compareFilter,
  })
  useEffect(() => {
    const cur = {
      query, genreFilter, yearFilter, authorFilter, directorFilter,
      actorFilter, addedFrom, addedTo, finishedFrom, finishedTo, compareFilter,
    }
    const prev = prevFiltersRef.current
    prevFiltersRef.current = cur
    const changed = (Object.keys(cur) as (keyof typeof cur)[]).some((k) => cur[k] !== prev[k])
    if (!changed) return
    const curPage = Number(params.get('page') || '1')
    if (curPage <= 1) return
    const next = new URLSearchParams(params)
    next.delete('page')
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, genreFilter, yearFilter, authorFilter, directorFilter, actorFilter, addedFrom, addedTo, finishedFrom, finishedTo, compareFilter])

  if (notFound) {
    return (
      <Layout>
        <div className="py-24 text-center text-[var(--text-muted)]">{t('userNotFound')}</div>
      </Layout>
    )
  }

  const shelfNav = [
    { key: 'all' as ShelfKey,      label: t('allItems'),      dot: null,      icon: IoLayersOutline },
    { key: 'wishlist' as ShelfKey, label: t('shelfWishlist'), dot: '#6768ab', icon: IoBookmarkOutline },
    { key: 'active' as ShelfKey,   label: t('shelfActive'),   dot: '#f5a623', icon: IoTimeOutline },
    { key: 'done' as ShelfKey,     label: t('shelfDone'),     dot: '#3ec98a', icon: IoCheckmarkDoneOutline },
    { key: 'dnf' as ShelfKey,      label: t('shelfDNF'),      dot: '#647da3', icon: IoCloseCircleOutline },
    ...(!readOnly ? [{ key: 'favorites' as ShelfKey, label: t('favorites'), dot: '#ff7a85', icon: IoHeartOutline }] : []),
  ]

  const TYPE_ICON: Record<'book' | 'movie' | 'series', typeof IoBookOutline> = {
    book: IoBookOutline,
    movie: IoFilmOutline,
    series: IoTvOutline,
  }
  const TypeFilterIcon = typeFilter !== 'all' ? TYPE_ICON[typeFilter] : null

  // Reflects every currently-applied filter (shelf, type, collection, search,
  // rated/reviewed-only, …) — the same count that drives pagination — so it
  // tracks the type/collection filters, not just the shelf.
  const shelfCount = canUseServerSearch ? total : filtered.length

  return (
    <Layout>
      <div className="flex gap-6">

      {/* ── Desktop sidebar ── */}
      <aside className="hidden lg:flex w-52 flex-shrink-0 flex-col gap-0.5 self-start sticky top-24">
        {/* Shelf status nav */}
        <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
          {t('library')}
        </p>
        {shelfNav.map((s) => {
          const active = shelf === s.key
          const Icon = s.icon
          return (
            <button
              key={s.key}
              onClick={() => { setCollectionParam(null); setShelfParam(s.key) }}
              className="group relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors duration-200 hover:bg-[var(--surface-hover)]"
            >
              <span
                className={`absolute inset-0 origin-center rounded-lg bg-[var(--surface-active)] transition-all duration-200 ease-out ${
                  active ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
                }`}
              />
              {s.dot ? (
                <span className="relative h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: s.dot }} />
              ) : (
                <Icon className={`relative h-3.5 w-3.5 flex-shrink-0 transition-colors duration-200 ${active ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`} />
              )}
              <span className={`relative transition-colors duration-200 ${active ? 'font-medium text-[var(--text)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text)]'}`}>
                {s.label}
              </span>
            </button>
          )
        })}

        {/* Collections — own (editable) or another user's (view/filter only). */}
        {(!readOnly || visibleCollections.length > 0) && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center gap-1 px-2">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
                {t('collections') || 'Collections'}
              </p>
              {(visibleCollections.length + lists.length > 1) && (
                <button
                  onClick={() => {
                    setColSearchOpen((v) => !v)
                    setColSearchQuery('')
                    setTimeout(() => colSearchInputRef.current?.focus(), 30)
                  }}
                  title={t('search') || 'Search'}
                  className={`ml-auto flex-shrink-0 rounded-md p-1 transition-colors ${
                    colSearchOpen ? 'text-nonsprimary' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <IoSearch className="h-3 w-3" />
                </button>
              )}
            </div>
            {colSearchOpen && (
              <input
                ref={colSearchInputRef}
                value={colSearchQuery}
                onChange={(e) => setColSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { setColSearchOpen(false); setColSearchQuery('') } }}
                placeholder={t('searchCollectionsAndLists') || 'Search collections & lists…'}
                className="mb-1.5 h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] px-2.5 text-xs text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
              />
            )}

            {displayedCollectionTree.map((node) => (
              <CollectionTreeRow
                key={node.id}
                node={node}
                depth={0}
                activeId={collectionFilter}
                readOnly={readOnly}
                collapsedIds={collapsedColIds}
                onToggleCollapse={toggleCollapse}
                onSelect={(id) => setCollectionParam(collectionFilter === id ? null : id)}
                onSettings={setSettingsCol}
                onCreateUnder={startCreateUnder}
                creatingUnder={creatingUnder}
                newColName={newColName}
                setNewColName={setNewColName}
                newColInputRef={newColInputRef}
                onCommitCreate={commitCreate}
                onCancelCreate={cancelCreate}
                t={t}
              />
            ))}

            {collectionsOverflow && !activeCollectionHidden && (
              <button
                onClick={() => setCollectionsExpanded((v) => !v)}
                className="mt-0.5 flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <IoChevronDown className={`h-3 w-3 transition-transform ${collectionsExpanded ? 'rotate-180' : ''}`} />
                {collectionsExpanded
                  ? (t('showLess') || 'Show less')
                  : `${t('showAll') || 'Show all'} (${collectionTree.length})`}
              </button>
            )}

            {!readOnly && (creatingUnder === 'root' ? (
              <div className="mt-1 flex items-center gap-1">
                <input
                  ref={newColInputRef}
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitCreate()
                    if (e.key === 'Escape') cancelCreate()
                  }}
                  onBlur={() => { if (!newColName.trim()) cancelCreate() }}
                  placeholder={t('collectionName') || 'Name…'}
                  className="h-7 min-w-0 flex-1 rounded-md border border-[var(--primary-ring)] bg-[var(--input)] px-2 text-xs text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none"
                />
                <button onClick={commitCreate} className="flex-shrink-0 text-nonsprimary hover:opacity-70">
                  <IoCheckmark className="h-3.5 w-3.5" />
                </button>
                <button onClick={cancelCreate} className="flex-shrink-0 text-[var(--text-muted)] hover:opacity-70">
                  <IoClose className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => startCreateUnder('root')}
                className="mt-1 flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <IoAdd className="h-3.5 w-3.5" />
                {t('newCollection') || 'New collection'}
              </button>
            ))}
          </div>
        )}

        {/* Lists — Goodreads-style curated lists (title + description + a note
            per item). Distinct from Collections: each has its own page. */}
        {!readOnly && (
          <div className="mt-4">
            <p className="mb-1.5 flex items-center gap-1 px-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
              Lists
              <InfoTooltip text={t('listsInfoTooltip')} />
              <Link
                to={listsPageHref}
                title={t('listsOpenAll')}
                className="ml-auto flex-shrink-0 rounded-md p-1 text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
              >
                <IoExpandOutline className="h-3 w-3" />
              </Link>
            </p>

            {filteredLists.map((l) => (
              <Link
                key={l.id}
                to={`/list/${l.uuid || l.id}`}
                className="flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <IoLayersOutline className="h-3.5 w-3.5 flex-shrink-0" />
                <span className="min-w-0 truncate">{l.title}</span>
                <span className="ml-auto flex-shrink-0 text-[11px] text-[var(--text-muted)]">{l.count}</span>
              </Link>
            ))}

            {creatingList ? (
              <div className="mt-1 flex items-center gap-1">
                <input
                  ref={newListInputRef}
                  value={newListTitle}
                  onChange={(e) => setNewListTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitCreateList()
                    if (e.key === 'Escape') { setCreatingList(false); setNewListTitle('') }
                  }}
                  onBlur={() => { if (!newListTitle.trim()) setCreatingList(false) }}
                  placeholder="Name…"
                  className="h-7 min-w-0 flex-1 rounded-md border border-[var(--primary-ring)] bg-[var(--input)] px-2 text-xs text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none"
                />
                <button onClick={commitCreateList} className="flex-shrink-0 text-nonsprimary hover:opacity-70">
                  <IoCheckmark className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => { setCreatingList(false); setNewListTitle('') }} className="flex-shrink-0 text-[var(--text-muted)] hover:opacity-70">
                  <IoClose className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => { setCreatingList(true); setTimeout(() => newListInputRef.current?.focus(), 30) }}
                className="mt-1 flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <IoAdd className="h-3.5 w-3.5" />
                New list
              </button>
            )}
          </div>
        )}

      </aside>

      {/* ── Main content ── */}
      <div className="min-w-0 flex-1">

      {/* Header */}
      <div className="mb-2.5 sm:mb-4">
        <div className="flex items-center justify-between gap-2">
          <h1
            className={`min-w-0 flex-wrap items-center gap-1.5 text-lg font-bold tracking-tight text-[var(--text)] sm:flex sm:gap-2 sm:text-xl ${
              mobileSearchOpen ? 'hidden' : 'flex'
            }`}
          >
            {readOnly && ownerName ? t('libraryOf', { name: ownerName }) : shelfTitle}
            {activeCollection && (
              <span className="inline-flex items-center gap-1 text-sm font-medium text-[var(--text-muted)] sm:gap-1.5 sm:text-base">
                {t('inCollection')}
                <IoFolderOutline className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                {activeCollection.name}
              </span>
            )}
            {TypeFilterIcon && <TypeFilterIcon className="h-4 w-4 text-[var(--text-muted)]" />}
            <span className="text-sm font-medium text-[var(--text-muted)] sm:text-base">({shelfCount})</span>
          </h1>
          {/* Mobile search — inline with the title, expands full-width when focused */}
          <div
            className={`relative transition-all duration-200 sm:hidden ${
              mobileSearchOpen ? 'w-full' : 'w-44 max-w-[54%] shrink-0'
            }`}
          >
            <IoSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              ref={mobileSearchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setMobileSearchOpen(true)}
              onBlur={() => setMobileSearchOpen(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  mobileSearchInputRef.current?.blur()
                  setMobileSearchOpen(false)
                }
              }}
              placeholder={t('searchLibrary')}
              className={`h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--input)] pl-9 text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)] ${
                mobileSearchOpen || query ? 'pr-8' : 'pr-3'
              }`}
            />
            {(mobileSearchOpen || query) && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuery('')
                  mobileSearchInputRef.current?.blur()
                  setMobileSearchOpen(false)
                }}
                aria-label={t('close') || 'Close'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <IoClose className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Shelf tabs — mobile only */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5 lg:hidden">
        {shelfNav.map((s) => {
          const active = shelf === s.key
          const Icon = s.icon
          return (
            <button
              key={s.key}
              onClick={() => { setCollectionParam(null); setShelfParam(s.key) }}
              className="relative flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
            >
              <span
                className={`absolute inset-0 origin-center rounded-full border border-[var(--border)] bg-[var(--container-2)] transition-all duration-200 ease-out ${
                  active ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
                }`}
              />
              {s.dot ? (
                <span className="relative h-1.5 w-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: s.dot }} />
              ) : (
                <Icon className={`relative h-3 w-3 flex-shrink-0 transition-colors duration-200 ${active ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`} />
              )}
              <span className={`relative transition-colors duration-200 ${active ? 'font-medium text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{s.label}</span>
            </button>
          )
        })}
      </div>

      {/* Collection chips — mobile only. Own (editable) or another user's (view/filter only). */}
      {(!readOnly || visibleCollections.length > 0) && (
        <div className="mb-2 lg:hidden">
          {colSearchOpen && (
            <input
              ref={colSearchInputRef}
              value={colSearchQuery}
              onChange={(e) => setColSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { setColSearchOpen(false); setColSearchQuery('') } }}
              placeholder={t('searchCollectionsAndLists') || 'Search collections & lists…'}
              className="mb-1.5 h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] px-2.5 text-xs text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
            />
          )}
          <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 md:-mx-8 md:px-8">
            {(visibleCollections.length + lists.length > 1) && (
              <button
                onClick={() => {
                  setColSearchOpen((v) => !v)
                  setColSearchQuery('')
                  setTimeout(() => colSearchInputRef.current?.focus(), 30)
                }}
                title={t('search') || 'Search'}
                className={`flex shrink-0 items-center justify-center rounded-full border p-1.5 transition-colors ${
                  colSearchOpen
                    ? 'border-nonsprimary text-nonsprimary'
                    : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <IoSearch className="h-3 w-3" />
              </button>
            )}
            {filteredCollections.map((col) => {
              const active = collectionFilter === col.id
              return (
                <div
                  key={col.id}
                  className="relative flex shrink-0 items-stretch overflow-hidden rounded-full border border-[var(--border-subtle)] text-xs"
                >
                  <span
                    className={`absolute inset-0 origin-center rounded-full border border-[var(--border)] bg-[var(--container-2)] transition-all duration-200 ease-out ${
                      active ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
                    }`}
                  />
                  <button
                    onClick={() => setCollectionParam(active ? null : col.id)}
                    className={`relative flex items-center gap-1.5 py-1 pl-3 pr-2 transition-colors duration-200 ${active ? 'font-medium text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                  >
                    {/* Nested collections get a small indent mark — the mobile
                        chip row stays flat (no room for a real tree here). */}
                    {col.parent_id != null && <span className="text-[var(--placeholder)]">↳</span>}
                    <IoFolderOutline className="h-3 w-3 flex-shrink-0" />
                    {col.name}
                    <span className="opacity-50">{col.count}</span>
                  </button>
                  {/* Rename / move / delete — no hover on touch, so always visible here; own collections only. */}
                  {!readOnly && (
                    <button
                      onClick={() => setSettingsCol(col)}
                      title={`${t('settings') || 'Settings'}: ${col.name}`}
                      className="relative flex flex-shrink-0 items-center border-l border-[var(--border-subtle)] px-2 text-[var(--text-muted)]"
                    >
                      <IoSettingsOutline className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )
            })}
            {!readOnly && (creatingUnder === 'root' ? (
              <div className="flex shrink-0 items-center gap-1">
                <input
                  ref={newColInputRef}
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitCreate()
                    if (e.key === 'Escape') cancelCreate()
                  }}
                  onBlur={() => { if (!newColName.trim()) cancelCreate() }}
                  placeholder={t('collectionName') || 'Name…'}
                  className="h-7 w-32 rounded-full border border-[var(--primary-ring)] bg-[var(--input)] px-3 text-xs text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none"
                />
                <button onClick={commitCreate} className="flex-shrink-0 text-nonsprimary">
                  <IoCheckmark className="h-3.5 w-3.5" />
                </button>
                <button onClick={cancelCreate} className="flex-shrink-0 text-[var(--text-muted)]">
                  <IoClose className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => startCreateUnder('root')}
                className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-[var(--border-subtle)] px-3 py-1 text-xs text-[var(--text-muted)]"
              >
                <IoAdd className="h-3 w-3" />
                {t('newCollection') || 'New'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* List chips — mobile only */}
      {!readOnly && (
        <div className="mb-2.5 lg:hidden">
          <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 md:-mx-8 md:px-8">
            <Link
              to={listsPageHref}
              title={t('listsOpenAll')}
              className="flex shrink-0 items-center rounded-full border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)]"
            >
              <IoExpandOutline className="h-3.5 w-3.5" />
            </Link>
            {filteredLists.map((l) => (
              <Link
                key={l.id}
                to={`/list/${l.uuid || l.id}`}
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] py-1 pl-3 pr-2.5 text-xs text-[var(--text-muted)]"
              >
                <IoLayersOutline className="h-3 w-3 flex-shrink-0" />
                {l.title}
                <span className="opacity-50">{l.count}</span>
              </Link>
            ))}
            {creatingList ? (
              <div className="flex shrink-0 items-center gap-1">
                <input
                  ref={newListInputRef}
                  value={newListTitle}
                  onChange={(e) => setNewListTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitCreateList()
                    if (e.key === 'Escape') { setCreatingList(false); setNewListTitle('') }
                  }}
                  onBlur={() => { if (!newListTitle.trim()) setCreatingList(false) }}
                  placeholder="Name…"
                  className="h-7 w-32 rounded-full border border-[var(--primary-ring)] bg-[var(--input)] px-3 text-xs text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none"
                />
                <button onClick={commitCreateList} className="flex-shrink-0 text-nonsprimary">
                  <IoCheckmark className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => { setCreatingList(false); setNewListTitle('') }} className="flex-shrink-0 text-[var(--text-muted)]">
                  <IoClose className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => { setCreatingList(true); setTimeout(() => newListInputRef.current?.focus(), 30) }}
                className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-[var(--border-subtle)] px-3 py-1 text-xs text-[var(--text-muted)]"
              >
                <IoAdd className="h-3 w-3" />
                {t('listsNewList') || 'New list'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Stats strip — desktop only */}
      <div className="mb-6 hidden grid-cols-3 gap-3 sm:grid md:grid-cols-5">
        {statCards.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] px-4 py-3"
          >
            <p className="text-xl font-bold text-[var(--text)]">{s.value}</p>
            <p className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="mb-3.5 flex flex-wrap items-center gap-1.5 sm:mb-6 sm:gap-2">
        {/* Local library search — desktop (on mobile it sits inline in the header) */}
        <div className="relative hidden sm:block sm:w-56">
          <IoSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchLibrary')}
            className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--input)] pl-9 pr-3 text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
          />
        </div>

        {/* Type chips */}
        <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-0.5 sm:p-1">
          {(['all', 'book', 'movie', 'series'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setTypeFilterParam(f)}
              className="relative rounded-lg px-2.5 py-1 text-xs font-medium sm:px-3 sm:py-1.5"
            >
              <span
                className={`absolute inset-0 origin-center rounded-lg bg-[var(--surface-active)] transition-all duration-200 ease-out ${
                  typeFilter === f ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
                }`}
              />
              <span className={`relative transition-colors duration-200 ${typeFilter === f ? 'text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}>
                {f === 'all' ? t('all') : f === 'book' ? t('books') : f === 'movie' ? t('movies') : t('seriesPlural')}
              </span>
            </button>
          ))}
        </div>

        {/* Quick filters: only rated / only reviewed (combine for "reviews with a rating") */}
        <button
          onClick={toggleRatedParam}
          title={t('hasRating')}
          className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors sm:h-10 sm:px-3 ${
            hasRating
              ? 'border-transparent bg-[var(--primary-soft)] text-[var(--text)]'
              : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
        >
          <IoStar className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t('hasRating')}</span>
        </button>
        <button
          onClick={toggleReviewedParam}
          title={t('hasReview')}
          className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors sm:h-10 sm:px-3 ${
            hasReview
              ? 'border-transparent bg-[var(--primary-soft)] text-[var(--text)]'
              : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
        >
          <IoChatbubbleOutline className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t('hasReview')}</span>
        </button>

        {/* Sort + direction */}
        <div className="flex items-center gap-1">
        <div className="relative">
          <button
            onClick={() => {
              setShowSortMenu((v) => !v)
              setShowFilterMenu(false)
            }}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] sm:h-10 sm:gap-2 sm:px-3 sm:text-sm"
          >
            <span className="hidden sm:inline">{sortLabels[sort]}</span>
            <span className="sm:hidden">{t('sortBy')}</span>
            <IoChevronDown className="h-3.5 w-3.5" />
          </button>
          {showSortMenu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setShowSortMenu(false)} />
              {/* Mobile: bottom sheet, offset above the floating bottom nav pill */}
              <div className="fixed inset-x-4 bottom-24 z-40 rounded-2xl border border-[var(--border)] bg-[var(--container-2)] pb-3 pt-3 shadow-2xl sm:hidden">
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-subtle)]" />
                <p className="mb-1 px-4 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">{t('sortBy')}</p>
                {(Object.keys(sortLabels) as SortKey[]).map((k) => (
                  <button
                    key={k}
                    onClick={() => { setSortParam(k); setShowSortMenu(false) }}
                    className={`flex w-full items-center gap-3 px-4 py-3.5 text-sm transition-colors ${
                      sort === k ? 'font-medium text-[var(--text)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <span className="flex-1 text-left">{sortLabels[k]}</span>
                    {sort === k && <IoCheckmark className="h-4 w-4 text-nonsprimary" />}
                  </button>
                ))}
              </div>
              {/* Desktop: dropdown */}
              <div className="absolute right-0 top-full z-40 mt-2 hidden w-48 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--container-2)] p-1 sm:block">
                {(Object.keys(sortLabels) as SortKey[]).map((k) => (
                  <button
                    key={k}
                    onClick={() => { setSortParam(k); setShowSortMenu(false) }}
                    className={`block w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                      sort === k
                        ? 'bg-[var(--surface-active)] text-[var(--text)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
                    }`}
                  >
                    {sortLabels[k]}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <button
          onClick={toggleDir}
          title={sortDir === 'desc' ? 'Sort ascending' : 'Sort descending'}
          className={`flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] transition-colors sm:h-10 sm:w-10 ${
            sortDir === 'asc'
              ? 'bg-[var(--surface-active)] text-[var(--text)]'
              : 'bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
          }`}
        >
          {sortDir === 'asc' ? <BsSortUp className="h-4 w-4" /> : <BsSortDown className="h-4 w-4" />}
        </button>
        </div>

        {/* Advanced filters */}
        <div className="relative">
          <button
            onClick={() => {
              setShowFilterMenu((v) => !v)
              setShowSortMenu(false)
            }}
            title={t('filters')}
            className={`flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] transition-colors sm:h-10 sm:w-10 ${
              showFilterMenu || hasAdvanced
                ? 'bg-[var(--surface-active)] text-[var(--text)]'
                : 'bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
            }`}
          >
            <IoOptionsOutline className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
          {showFilterMenu && (() => {
            const filterFields = (
              <>
                {hasAdvanced && (
                  <button
                    onClick={() => {
                      setGenreFilter('')
                      setYearFilter('')
                      setAuthorFilter('')
                      setDirectorFilter('')
                      setActorFilter('')
                      setAddedFrom('')
                      setAddedTo('')
                      setFinishedFrom('')
                      setFinishedTo('')
                      const next = new URLSearchParams(params)
                      next.delete('rated')
                      next.delete('reviewed')
                      next.delete('page')
                      setParams(next, { replace: true })
                    }}
                    className="self-end text-xs text-nonsprimaryfocus hover:underline"
                  >
                    {t('clearFilters')}
                  </button>
                )}

                <input
                  value={genreFilter}
                  onChange={(e) => setGenreFilter(e.target.value)}
                  placeholder={t('genre')}
                  className={filterInput}
                />
                <input
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  placeholder={t('year')}
                  className={filterInput}
                />
                {/* Per-type: author for books, director/actor for screen media. Author
                    and director use a person selector (matching the media edit modal)
                    backed by the people already in this library. */}
                {(typeFilter === 'book' || typeFilter === 'all') && (
                  <PersonSelectFilter
                    value={authorFilter}
                    onChange={setAuthorFilter}
                    options={authorOptions}
                    placeholder={t('author')}
                    className={filterInput}
                  />
                )}
                {(typeFilter === 'movie' || typeFilter === 'series' || typeFilter === 'all') && (
                  <>
                    <PersonSelectFilter
                      value={directorFilter}
                      onChange={setDirectorFilter}
                      options={directorOptions}
                      placeholder={t('director')}
                      className={filterInput}
                    />
                    <input
                      value={actorFilter}
                      onChange={(e) => setActorFilter(e.target.value)}
                      placeholder={t('actor')}
                      className={filterInput}
                    />
                  </>
                )}

                {/* Date added range */}
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  {t('addedAfter')}
                  <DatePicker value={addedFrom} onChange={setAddedFrom} max={addedTo || undefined} placeholder="—" />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  {t('addedBefore')}
                  <DatePicker value={addedTo} onChange={setAddedTo} min={addedFrom || undefined} placeholder="—" />
                </div>

                {/* Date finished range */}
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  {t('finishedAfter')}
                  <DatePicker value={finishedFrom} onChange={setFinishedFrom} max={finishedTo || undefined} placeholder="—" />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  {t('finishedBefore')}
                  <DatePicker value={finishedTo} onChange={setFinishedTo} min={finishedFrom || undefined} placeholder="—" />
                </div>

                {/* Comparison vs your shelf — only when browsing another user's library */}
                {readOnly && (
                  <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-1">
                    {([
                      { key: 'all', label: t('compareAll') },
                      { key: 'shared', label: t('compareShared') },
                      { key: 'onlyTheirs', label: t('compareOnlyTheirs') },
                    ] as const).map((c) => (
                      <button
                        key={c.key}
                        onClick={() => setCompareFilter(c.key)}
                        className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                          compareFilter === c.key
                            ? 'bg-[var(--surface-active)] text-[var(--text)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )
            return (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowFilterMenu(false)} />
                {/* Mobile: bottom sheet, offset above the floating bottom nav pill */}
                <div className="fixed inset-x-4 bottom-24 z-40 flex max-h-[65vh] flex-col gap-3 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--container-2)] p-4 shadow-2xl sm:hidden">
                  <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-[var(--border-subtle)]" />
                  {filterFields}
                </div>
                {/* Desktop: dropdown */}
                <div className="absolute right-0 top-full z-40 mt-2 hidden max-h-[70vh] w-72 flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--container-2)] p-3 sm:flex">
                  {filterFields}
                </div>
              </>
            )
          })()}
        </div>

        {/* Batch select — own library only */}
        {!readOnly && (
          <button
            onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
            title={t('batchSelect')}
            className={`flex h-9 items-center gap-2 rounded-xl border px-2.5 text-sm transition-colors sm:h-10 sm:px-3 ${
              selectMode
                ? 'border-transparent bg-[var(--primary-soft)] text-[var(--text)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
            }`}
          >
            <IoCheckmarkCircleOutline className="h-4 w-4" />
            <span className="hidden sm:inline">{selectMode ? t('cancel') : t('batchSelect')}</span>
          </button>
        )}

        {/* View toggle */}
        <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-0.5 sm:p-1">
          <button onClick={() => setView('grid')} title={t('gridView')} className="relative rounded-lg p-1.5">
            <span
              className={`absolute inset-0 origin-center rounded-lg bg-[var(--surface-active)] transition-all duration-200 ease-out ${
                view === 'grid' ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
              }`}
            />
            <IoGridOutline className={`relative h-4 w-4 transition-colors duration-200 ${view === 'grid' ? 'text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`} />
          </button>
          <button onClick={() => setView('list')} title={t('listView')} className="relative rounded-lg p-1.5">
            <span
              className={`absolute inset-0 origin-center rounded-lg bg-[var(--surface-active)] transition-all duration-200 ease-out ${
                view === 'list' ? 'scale-100 opacity-100' : 'scale-[0.8] opacity-0'
              }`}
            />
            <IoListOutline className={`relative h-4 w-4 transition-colors duration-200 ${view === 'list' ? 'text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`} />
          </button>
        </div>

        {/* Import (Goodreads CSV, etc.) — own library only */}
        {!readOnly && (
          <>
            <button
              onClick={() => setShowScan(true)}
              title={t('scanBarcode')}
              className="flex h-9 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] sm:h-10 sm:px-3"
            >
              <IoBarcodeOutline className="h-4 w-4" />
              <span className="hidden sm:inline">{t('scanBarcode')}</span>
            </button>
            <button
              onClick={() => setShowImport(true)}
              title={t('importLibrary') || 'Import'}
              className="flex h-9 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] sm:h-10 sm:px-3"
            >
              <IoCloudUploadOutline className="h-4 w-4" />
              <span className="hidden sm:inline">{t('import') || 'Import'}</span>
            </button>
            <button
              onClick={() => setShowExport(true)}
              title={t('exportLibrary')}
              className="flex h-9 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] sm:h-10 sm:px-3"
            >
              <IoDownloadOutline className="h-4 w-4" />
              <span className="hidden sm:inline">{t('exportLabel')}</span>
            </button>
          </>
        )}

        <div className="ml-auto hidden text-sm text-[var(--text-muted)] md:block">
          {t('showing', { n: filtered.length, total: canUseServerSearch ? total : items.length })}
        </div>
      </div>

      <MediaModal
        isOpen={showForm !== null}
        initialType={showForm || 'book'}
        onClose={() => setShowForm(null)}
        onSave={handleSave}
      />
      <ImportModal
        isOpen={showImport}
        onClose={() => setShowImport(false)}
        onImported={() => libraryService.getItems().then(setItems)}
      />
      <ScanIsbnModal
        isOpen={showScan}
        onClose={() => setShowScan(false)}
        onAdded={() => libraryService.getItems().then(setItems)}
      />
      <MediaDetailModal item={detailItem} onClose={() => setDetailItem(null)} />
      <FinishModal
        isOpen={finishItem !== null}
        item={finishItem}
        onClose={() => setFinishItem(null)}
        onFinished={async () => {
          const item = finishItem
          setFinishItem(null)
          if (!item) return
          const updated = await libraryService.getItem(item.id)
          myRatingsRef.current = null
          if (updated) setMyByMediaId((prev) => new Map(prev).set(item.id, { status: updated.status, rating: updated.rating }))
        }}
      />
      {showExport && (
        <ExportModal collections={collections} onClose={() => setShowExport(false)} />
      )}
      {settingsCol && (
        <CollectionSettingsModal
          collection={settingsCol}
          allCollections={collections}
          items={items}
          onClose={() => setSettingsCol(null)}
          onDone={handleSettingsDone}
        />
      )}
      {showAddToCol && activeCollection && (
        <AddToCollectionModal
          collection={activeCollection}
          onClose={() => setShowAddToCol(false)}
          onChanged={() => setReloadKey((k) => k + 1)}
        />
      )}

      {/* Content */}
      {(() => {
        const showCollectionAddCard = !!activeCollection && !readOnly && !selectMode
        if (loading) {
          return (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] animate-pulse rounded-2xl bg-[var(--surface)]" />
              ))}
            </div>
          )
        }
        if (filtered.length === 0 && !showCollectionAddCard) {
          return (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border)] py-20 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface)]">
                <IoLibraryOutline className="h-7 w-7 text-[var(--text-muted)]" />
              </div>
              <p className="text-base font-medium text-[var(--text)]">{t('noResults')}</p>
              <p className="text-sm text-[var(--text-muted)]">{t('noResultsHint')}</p>
            </div>
          )
        }
        if (view === 'grid') {
          return (
            <>
              <div className="grid animate-fade-up grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
                {paged.map((it) => (
                  <MediaCard
                    key={it.id}
                    item={it}
                    view="grid"
                    onOpenDetail={selectMode ? undefined : setDetailItem}
                    onFilterStatus={selectMode ? undefined : (s) => {
                      const next = new URLSearchParams(params)
                      next.set('shelf', s)
                      next.delete('page')
                      setParams(next, { replace: true })
                    }}
                    onFilterType={selectMode ? undefined : setTypeFilterParam}
                    progress={progressMap.get(it.id)}
                    selectable={selectMode}
                    selected={selectedIds.has(it.id)}
                    onToggleSelect={toggleSelect}
                  />
                ))}
                {showCollectionAddCard && (
                  <button
                    type="button"
                    onClick={() => setShowAddToCol(true)}
                    className="group flex min-h-[180px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)]/30 p-4 text-center transition-colors hover:border-nonsprimary hover:bg-[var(--surface-hover)]"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--container-2)] text-[var(--text-muted)] transition-colors group-hover:bg-nonsprimary group-hover:text-white">
                      <IoAdd className="h-4 w-4" />
                    </span>
                    <span className="text-xs font-medium text-[var(--text-muted)] transition-colors group-hover:text-[var(--text)]">
                      {t('addToCollection') || 'Add to collection'}
                    </span>
                  </button>
                )}
              </div>
              <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} t={t} />
            </>
          )
        }
        return (
          <>
            <div className="flex animate-fade-up flex-col gap-2">
              {paged.map((it) => (
                <MediaCard
                  key={it.id}
                  item={it}
                  view="list"
                  showReview
                  onOpenDetail={selectMode ? undefined : setDetailItem}
                  compareName={readOnly ? ownerName : undefined}
                  myEntry={readOnly ? myByMediaId.get(it.id) : undefined}
                  onMyStatusChange={readOnly ? handleMyStatusChange : undefined}
                  onMyRemove={readOnly ? handleMyRemove : undefined}
                  progress={progressMap.get(it.id)}
                  selectable={selectMode}
                  selected={selectedIds.has(it.id)}
                  onToggleSelect={toggleSelect}
                />
              ))}
              {showCollectionAddCard && (
                <button
                  type="button"
                  onClick={() => setShowAddToCol(true)}
                  className="group flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)]/30 px-4 py-2.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:border-nonsprimary hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                >
                  <IoAdd className="h-4 w-4" />
                  <span>{t('addToCollection') || 'Add to collection'}</span>
                </button>
              )}
            </div>
            <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} t={t} />
          </>
        )
      })()}

      {/* Batch action bar — floating, appears while selecting. Offset above the
          mobile bottom-nav pill (same as the sort/filter sheets). */}
      {selectMode && (
        <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 sm:bottom-6">
          <div className="flex max-w-full flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--container-2)] p-2.5 shadow-2xl sm:flex-row sm:items-center">
            <div className="flex items-center justify-between gap-3 px-1.5">
              <span className="text-sm font-medium text-[var(--text)]">
                {t('batchSelected', { n: selectedIds.size })}
              </span>
              <button
                onClick={toggleSelectAll}
                className="text-xs font-medium text-nonsprimary hover:underline"
              >
                {allPageSelected ? t('batchClear') : t('batchSelectAll')}
              </button>
            </div>
            <div className="hidden h-6 w-px bg-[var(--border-subtle)] sm:block" />
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {batchActions.map((a) => {
                const Icon = a.icon
                return (
                  <button
                    key={a.key}
                    onClick={() => applyBatch(a.key)}
                    disabled={batchBusy || selectedIds.size === 0}
                    title={a.label}
                    className={`flex h-9 flex-shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
                      a.danger
                        ? 'border-transparent bg-red-500/10 text-red-500 hover:bg-red-500/20'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 flex-shrink-0" style={a.color ? { color: a.color } : undefined} />
                    <span className="whitespace-nowrap">{a.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
      </div>{/* end main content */}
      </div>{/* end 2-col flex */}
    </Layout>
  )
}
