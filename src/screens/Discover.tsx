'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from '@/lib/router'
import Layout from '../components/layout/Layout'
import MobileHeaderRow from '../components/layout/MobileHeaderRow'
import CatalogCard from '@/components/media/CatalogCard'
import FindSomething from '@/components/import-export/FindSomething'
import AboutBadge from '@/components/discover/AboutBadge'
import ListCard from '@/components/discover/ListCard'
import PopularReviews from '@/components/discover/PopularReviews'
import ForYouRail from '@/components/discover/ForYouRail'
import BoringAvatar from '@/components/ui/BoringAvatar'
import ShelfStatusBar from '@/components/media/ShelfStatusBar'
import FinishModal from '@/components/reading/FinishModal'
import CreateChallengeModal from '@/components/challenges/CreateChallengeModal'
import BingoTab from '@/components/bingo/BingoTab'
import ChallengeAvatarStack, { type ChallengeViewer } from '@/components/challenges/ChallengeAvatarStack'
import type { CatalogItem } from '../services/catalogService'
import { discoverService } from '../services/discoverService'
import type { DiscoverGenre, DiscoverPerson, Spotlights } from '../services/discoverService'
import { libraryService } from '../services/libraryService'
import { listService } from '../services/listService'
import { connectionService } from '../services/connectionService'
import { challengeService } from '../services/challengeService'
import { getFriendUsers, type Activity } from '../services/activityService'
import type { MediaItem, MediaType, ShelfStatus, CuratedListDiscoverEntry, Franchise, Challenge } from '../types'
import { typeWord, goalLabel, conditionText, challengeTitle, isGoalChallenge } from '../lib/challenge'
import { isHorizon } from '../lib/horizon'
import { useLanguage } from '../contexts/LanguageContext'
import { useAuth } from '../contexts/AuthContext'
import ScrollToTop from '@/components/ui/ScrollToTop'
import { useLoginModal } from '../contexts/LoginModalContext'
import {
  IoStar, IoPeopleOutline, IoLogInOutline, IoSparklesOutline, IoArrowForward,
  IoChevronBack, IoChevronForward, IoLayersOutline, IoPlanetOutline, IoTrophyOutline, IoAdd,
  IoLockClosedOutline, IoRibbonOutline,
} from 'react-icons/io5'
import { mediaPath } from '../lib/paths'
import TypeBadge from '@/components/badges/TypeBadge'
import BookCover from '@/components/media/BookCover'

type Translate = (k: string, v?: Record<string, string | number>) => string

const creditOf = (it: CatalogItem) => (it.type === 'book' ? it.author : it.director || it.author)
// Builds the minimal MediaItem shape ShelfStatusBar needs from a catalog row.
const shelfItemOf = (it: CatalogItem): MediaItem => ({
  id: it.id, uuid: it.uuid, type: it.type, title: it.title, author: it.author, director: it.director,
  coverUrl: it.coverUrl, year: it.year, genre: it.genre, description: it.description,
})
// A creator's role → localized label (falls back to the raw role).
const roleLabel = (t: Translate, role: string) => {
  const key = 'role' + role.charAt(0).toUpperCase() + role.slice(1)
  const label = t(key)
  return label === key ? role : label
}

// A person surfaced from the catalog: the author of their books or the director
// of their films, plus every loaded title they're behind. Computed server-side.
type Creator = DiscoverPerson

type TypeFilter = 'all' | MediaType
type PageTab = 'discover' | 'lists' | 'challenges' | 'bingo'

export type InitialDiscoverData = {
  hero?: CatalogItem[]
  trending?: CatalogItem[]
  people?: DiscoverPerson[]
  lists?: CuratedListDiscoverEntry[]
}

export default function DiscoverPage({ initialDiscover }: { initialDiscover?: InitialDiscoverData } = {}) {
  const { t } = useLanguage()
  const { user: authUser, isAuthenticated, loading: authLoading } = useAuth()
  const { openLogin } = useLoginModal()
  const navigate = useNavigate()

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  // The page tab and the new-challenge popup live in the URL — /discover?tab=challenges
  // and /discover?tab=challenges&create — so both are linkable and survive a
  // reload and back/forward.
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const pageTab: PageTab =
    tabParam === 'challenges' ? 'challenges' : tabParam === 'bingo' ? 'bingo' : tabParam === 'lists' ? 'lists' : 'discover'
  const showCreateChallenge = pageTab === 'challenges' && searchParams.has('create') && isAuthenticated
  const setPageTab = (tab: PageTab) => {
    const next = new URLSearchParams(searchParams)
    next.delete('create')
    // A board that was open in the Bingo tab (or arrived via a share link) shouldn't follow you to another tab.
    next.delete('b')
    next.delete('share')
    if (tab === 'discover') next.delete('tab')
    else next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }
  const setShowCreateChallenge = useCallback((open: boolean) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', 'challenges')
    if (open) next.set('create', '')
    else next.delete('create')
    // Opening is a real navigation step (Back closes the popup); closing
    // replaces the entry so it doesn't pile up history.
    setSearchParams(next, open ? undefined : { replace: true })
  }, [searchParams, setSearchParams])
  // Every section below is computed by the backend /api/discover/* endpoints;
  // the page just holds and renders what it's given (no in-memory derivation).
  const hasInitial = Boolean(
    initialDiscover &&
      ((initialDiscover.hero?.length ?? 0) > 0 ||
        (initialDiscover.trending?.length ?? 0) > 0 ||
        (initialDiscover.people?.length ?? 0) > 0),
  )
  const [hero, setHero] = useState<CatalogItem[]>(initialDiscover?.hero ?? [])
  const [trending, setTrending] = useState<CatalogItem[]>(initialDiscover?.trending ?? [])
  const [newest, setNewest] = useState<CatalogItem[]>([])
  const [newReleases, setNewReleases] = useState<CatalogItem[]>([])
  const [newestBooks, setNewestBooks] = useState<CatalogItem[]>([])
  const [newestMovies, setNewestMovies] = useState<CatalogItem[]>([])
  const [spotlights, setSpotlights] = useState<Spotlights | null>(null)
  const [genres, setGenres] = useState<DiscoverGenre[]>([])
  const [creators, setCreators] = useState<Creator[]>(initialDiscover?.people ?? [])
  const [curatedLists, setCuratedLists] = useState<CuratedListDiscoverEntry[]>(initialDiscover?.lists ?? [])
  const [universes, setUniverses] = useState<Franchise[]>([])
  // The viewer's shelf status per media id, for only the items currently shown
  // (badging "in library" / the status picker). Fetched in one batched lookup
  // by id — like the search page — instead of pulling the whole library. Keyed
  // by media id (a string), same id the catalog rows carry.
  const [shelfStatus, setShelfStatus] = useState<Map<string, ShelfStatus>>(new Map())
  const [added, setAdded] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(!hasInitial)
  const [finishItem, setFinishItem] = useState<CatalogItem | null>(null)

  // Lists tab — official + community lists, fetched lazily on first open.
  const [officialLists, setOfficialLists] = useState<CuratedListDiscoverEntry[]>([])
  const [communityLists, setCommunityLists] = useState<CuratedListDiscoverEntry[]>([])
  const [listsLoading, setListsLoading] = useState(false)
  const [listsLoaded, setListsLoaded] = useState(false)

  // Challenges tab — fetched lazily, only once the tab is actually opened.
  const [challenges, setChallenges] = useState<Challenge[]>([])
  const [challengesLoading, setChallengesLoading] = useState(false)
  // Friends map (nons user id -> display info), for prioritizing "you" and
  // your friends in a challenge's avatar stack — same source Profile.tsx and
  // the activity feed use. Only worth fetching once the Challenges tab is open.
  const [friendMap, setFriendMap] = useState<Map<number, Activity['user']>>(new Map())

  const scopeType = typeFilter === 'all' ? undefined : typeFilter

  // Fetch every scoped section from the backend in parallel. The per-type
  // "newest books/movies" rails and the popular spotlights only render in the
  // "all" scope, so they're fetched only then.
  useEffect(() => {
    let cancelled = false
    if (!hasInitial || typeFilter !== 'all') setLoading(true)
    const isAll = typeFilter === 'all'
    Promise.all([
      discoverService.hero(scopeType),
      discoverService.trending(scopeType),
      discoverService.newest(scopeType),
      discoverService.newReleases(scopeType),
      discoverService.genres(scopeType),
      discoverService.people(scopeType),
      isAll ? discoverService.newest('book') : Promise.resolve([]),
      isAll ? discoverService.newest('movie') : Promise.resolve([]),
      isAll ? discoverService.spotlights() : Promise.resolve(null),
    ])
      .then(([heroItems, trend, news, releases, genreGroups, people, newBooks, newMovies, spots]) => {
        if (cancelled) return
        setHero(heroItems)
        setTrending(trend)
        setNewest(news)
        setNewReleases(releases)
        setGenres(genreGroups)
        setCreators(people)
        setNewestBooks(newBooks)
        setNewestMovies(newMovies)
        setSpotlights(spots)
        setLoading(false)
      })
      .catch(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [typeFilter, scopeType])

  // The unique media ids across every section currently rendered — the set we
  // need shelf statuses for.
  const shownIds = useMemo(() => {
    const ids = new Set<string>()
    const add = (arr: CatalogItem[]) => arr.forEach((it) => ids.add(it.id))
    add(hero); add(trending); add(newest); add(newReleases); add(newestBooks); add(newestMovies)
    if (spotlights) { add(spotlights.book); add(spotlights.movie); add(spotlights.series) }
    genres.forEach((g) => add(g.items))
    creators.forEach((c) => add(c.works))
    return [...ids]
  }, [hero, trending, newest, newReleases, newestBooks, newestMovies, spotlights, genres, creators])

  // Batch-fetch shelf statuses for exactly the shown items (one small request),
  // instead of downloading the whole library to badge cards.
  useEffect(() => {
    if (authLoading || !isAuthenticated || shownIds.length === 0) return
    let cancelled = false
    libraryService.getStatuses(shownIds).then((m) => { if (!cancelled) setShelfStatus(m) }).catch(() => {})
    return () => { cancelled = true }
  }, [authLoading, isAuthenticated, shownIds])

  // Curated lists don't scope by type/filter — fetched once.
  useEffect(() => {
    listService.discoverLists(8).then(setCuratedLists).catch(() => {})
  }, [])

  // Lists tab — loaded the first time it's opened (official lists first, then
  // the most substantial community ones, minus any already shown as official).
  useEffect(() => {
    if (pageTab !== 'lists' || listsLoaded) return
    let cancelled = false
    setListsLoading(true)
    Promise.all([
      listService.officialLists().catch(() => [] as CuratedListDiscoverEntry[]),
      listService.discoverLists(30).catch(() => [] as CuratedListDiscoverEntry[]),
    ]).then(([official, community]) => {
      if (cancelled) return
      const officialIds = new Set(official.map((l) => l.id))
      setOfficialLists(official)
      setCommunityLists(community.filter((l) => !officialIds.has(l.id)))
      setListsLoaded(true)
      setListsLoading(false)
    })
    return () => { cancelled = true; setListsLoading(false) }
  }, [pageTab, listsLoaded])

  // Universes (franchises) — shared catalog data, not scoped by type/filter.
  useEffect(() => {
    connectionService.searchFranchises('').then(setUniverses).catch(() => {})
  }, [])

  // Challenges — fetched (and refetched) each time the tab is opened, so
  // progress reflects anything the viewer did since the last visit.
  useEffect(() => {
    if (pageTab !== 'challenges') return
    let cancelled = false
    setChallengesLoading(true)
    challengeService.listChallenges()
      .then((list) => { if (!cancelled) setChallenges(list) })
      .finally(() => { if (!cancelled) setChallengesLoading(false) })
    return () => { cancelled = true }
  }, [pageTab])

  // Friends — same lazy-on-tab-open loading as the challenges themselves.
  useEffect(() => {
    if (pageTab !== 'challenges' || !authUser) return
    let cancelled = false
    getFriendUsers({
      id: authUser.id, name: authUser.name || authUser.username, handle: authUser.username,
      uuid: authUser.uuid, avatar: authUser.avatar_url, role: authUser.role, horizon: isHorizon(authUser.horizon),
    }).then((m) => { if (!cancelled) setFriendMap(m) })
    return () => { cancelled = true }
  }, [pageTab, authUser])

  // A signed-out visitor following a /discover?tab=challenges&create link gets
  // the login prompt instead of the popup, and the param is dropped.
  const wantsCreate = pageTab === 'challenges' && searchParams.has('create')
  useEffect(() => {
    if (!wantsCreate || authLoading || isAuthenticated) return
    openLogin('challenge')
    const next = new URLSearchParams(searchParams)
    next.delete('create')
    setSearchParams(next, { replace: true })
  }, [wantsCreate, authLoading, isAuthenticated, openLogin, searchParams, setSearchParams])

  const handleJoinChallenge = async (c: Challenge) => {
    if (!isAuthenticated) {
      openLogin('challenge')
      return
    }
    const updated = await challengeService.joinChallenge(c.id)
    setChallenges((prev) => prev.map((x) => (x.id === c.id ? updated : x)))
  }
  const handleLeaveChallenge = async (c: Challenge) => {
    await challengeService.leaveChallenge(c.id)
    setChallenges((prev) => prev.map((x) => (x.id === c.id ? { ...x, joined: false, progress: undefined, target: undefined } : x)))
  }

  const inLibrary = (it: CatalogItem) => shelfStatus.has(it.id) || added.has(it.id)
  const statusOf = (it: CatalogItem): ShelfStatus | null =>
    shelfStatus.get(it.id) ?? (added.has(it.id) ? 'wishlist' : null)

  const handleAdd = async (it: CatalogItem) => {
    if (!isAuthenticated) {
      openLogin('shelf')
      return
    }
    const payload: Omit<MediaItem, 'id'> & { id?: string } = {
      id: it.id, type: it.type, title: it.title, author: it.author, director: it.director,
      coverUrl: it.coverUrl, year: it.year, genre: it.genre, description: it.description, status: 'wishlist',
    }
    await libraryService.addItem(payload)
    setShelfStatus((prev) => new Map(prev).set(it.id, 'wishlist'))
    setAdded((prev) => new Set(prev).add(it.id))
  }
  // Anonymous visitors get a plain "Add" button that just opens the login
  // modal; signed-in visitors get the full shelf status bar via
  // shelfStatusProp below instead, so this only ever fires for signed-out cards.
  const addProp = (_it: CatalogItem) => (isAuthenticated ? undefined : () => openLogin('shelf'))

  // Full status picker (want to / reading / finished / dnf), used by the hero
  // carousel instead of a plain add button. Adds the item on first pick, then
  // patches its shelf status on every pick after that.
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
    // On the shelf already? patch its status; otherwise add it. Both address the
    // catalog row by its media id, so no full-library copy is needed.
    if (shelfStatus.has(it.id)) {
      await libraryService.updateItem(it.id, { status })
    } else {
      await libraryService.addItem({
        id: it.id, type: it.type, title: it.title, author: it.author, director: it.director,
        coverUrl: it.coverUrl, year: it.year, genre: it.genre, description: it.description, status,
      })
    }
    setShelfStatus((prev) => new Map(prev).set(it.id, status))
    setAdded((prev) => new Set(prev).add(it.id))
  }

  // Full ShelfStatusBar for signed-in cards (want to/reading/finished/dnf +
  // collections, same as the library/media pages); undefined for signed-out
  // visitors, so their cards fall back to the plain "Add" button (addProp)
  // above, which just opens the login modal.
  const shelfStatusProp = (it: CatalogItem) =>
    isAuthenticated
      ? { current: statusOf(it), onChange: (status: ShelfStatus) => handleStatusChange(it, status) }
      : undefined

  const toggles: { key: TypeFilter; label: string }[] = [
    { key: 'all', label: t('filterAll') },
    { key: 'book', label: t('books') },
    { key: 'movie', label: t('movies') },
    { key: 'series', label: t('seriesPlural') },
  ]

  const pageTabs: { key: PageTab; label: string }[] = [
    { key: 'discover', label: t('discover') },
    { key: 'lists', label: t('lists') },
    { key: 'challenges', label: t('challenges') },
    { key: 'bingo', label: t('bingo') },
  ]

  return (
    <Layout>
      {/* Mobile-only logo + catalog search row — the bottom nav pill has no
          search entry and desktop's inline HeaderSearch isn't reachable on
          small screens, so without this mobile visitors here (including
          signed-out ones landing on Home) had no way to search at all. */}
      <MobileHeaderRow t={t} />

      {/* Compact "about Nons" strip — the condensed stand-in for the old full
          marketing landing page. Signed-out only; a signed-in visitor already
          knows what the app is. Above the Discover/Challenges tabs, so it's
          the first thing seen regardless of which tab is active. */}
      {!authLoading && !isAuthenticated && <AboutBadge t={t} />}

      {/* Top bar — minimal, home-page feel: the scope segmented control leads. */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)] md:text-[1.75rem] md:leading-9">{pageTabs.find((tb) => tb.key === pageTab)?.label}</h1>
        {/* Always rendered (just hidden off the discover tab) so this row's
            height stays constant — conditionally unmounting it shrank the row
            and shifted the page tabs below whenever you switched tabs. */}
        <div className={`flex rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-1 ${pageTab !== 'discover' ? 'invisible' : ''}`}>
            {toggles.map((tg) => (
              <button
                key={tg.key}
                onClick={() => setTypeFilter(tg.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  typeFilter === tg.key
                    ? 'bg-[var(--surface-active)] text-[var(--text)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {tg.label}
              </button>
            ))}
        </div>
      </div>

      {/* Page tabs — Discover / Challenges (the latter empty for now). Same
          underline style as the profile page's shelf tabs. */}
      <div className="no-scrollbar mb-6 flex gap-1 overflow-x-auto border-b border-[var(--border-subtle)]">
        {pageTabs.map((tb) => (
          <button
            key={tb.key}
            onClick={() => setPageTab(tb.key)}
            className={`relative whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors duration-200 ${
              pageTab === tb.key ? 'text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {tb.label}
            <span
              className={`absolute inset-x-0 -bottom-px h-0.5 origin-center rounded-full bg-nonsprimary transition-all duration-200 ease-out ${
                pageTab === tb.key ? 'scale-x-100 opacity-100' : 'scale-x-[0.8] opacity-0'
              }`}
            />
          </button>
        ))}
      </div>

      {pageTab === 'bingo' ? (
        <BingoTab />
      ) : pageTab === 'lists' ? (
        <ListsTab
          official={officialLists}
          community={communityLists}
          loading={listsLoading || !listsLoaded}
          onCreate={() => (isAuthenticated ? navigate('/lists?create') : openLogin('shelf'))}
          t={t}
        />
      ) : pageTab === 'challenges' ? (
        <div>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--text-muted)]">{t('challengesSubtitle') || 'Reading and watching goals the community is working on.'}</p>
            <button
              onClick={() => (isAuthenticated ? setShowCreateChallenge(true) : openLogin('challenge'))}
              className="flex flex-shrink-0 items-center gap-1.5 rounded-xl bg-nonsprimary px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-nonsprimaryfocus"
            >
              <IoAdd className="h-4 w-4" />
              {t('newChallenge') || 'New challenge'}
            </button>
          </div>

          {challengesLoading ? (
            <div className="grid animate-pulse gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-40 rounded-2xl bg-[var(--surface)]" />
              ))}
            </div>
          ) : challenges.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border)] py-20 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface)]">
                <IoTrophyOutline className="h-7 w-7 text-[var(--text-muted)]" />
              </div>
              <p className="text-base font-medium text-[var(--text)]">{t('noChallengesYet') || 'No challenges yet'}</p>
              <p className="text-sm text-[var(--text-muted)]">{t('noChallengesHint') || 'Be the first to start one.'}</p>
            </div>
          ) : (
            <div className="grid animate-fade-up gap-4 sm:grid-cols-2">
              {challenges.map((c) => (
                <ChallengeCard
                  key={c.id}
                  challenge={c}
                  onJoin={handleJoinChallenge}
                  onLeave={handleLeaveChallenge}
                  t={t}
                  viewer={authUser ? { id: authUser.id, name: authUser.name || authUser.username, avatarUrl: authUser.avatar_url } : null}
                  friendMap={friendMap}
                />
              ))}
            </div>
          )}

          <CreateChallengeModal
            isOpen={showCreateChallenge}
            onClose={() => setShowCreateChallenge(false)}
            onSaved={(c) => setChallenges((prev) => [c, ...prev])}
          />
        </div>
      ) : (
        <>
      {/* Discovery draw — an engaging "pick a vibe → deal 5 mystery cards"
          experience. Self-contained (fetches its own multi-type pool), so it
          renders above the fold regardless of the page's own loading state. */}
      <FindSomething t={t} />

      {/* Sign-in nudge for anonymous visitors. */}
      {!authLoading && !isAuthenticated && (
        <button
          onClick={() => openLogin('shelf')}
          className="mb-6 flex w-full items-center justify-center gap-2 rounded-xl border border-nonsprimary/40 bg-[var(--primary-soft)] px-4 py-2.5 text-sm font-medium text-nonsprimaryfocus transition-colors hover:bg-[var(--primary-soft)]/70"
        >
          <IoLogInOutline className="h-4 w-4" />
          {t('signInToAdd')}
        </button>
      )}

      {loading ? (
        <div className="animate-pulse">
          <div className="mb-8 h-52 rounded-2xl bg-[var(--surface)]" />
          <div className="grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aspect-[2/3] rounded-[5px] bg-[var(--surface)]" />
            ))}
          </div>
        </div>
      ) : (
        <div className="animate-fade-up">
          {/* ── Cinematic hero carousel ── */}
          <HeroCarousel items={hero} canAdd={isAuthenticated} statusOf={statusOf} onStatusChange={handleStatusChange} t={t} />

          {/* ── Personalized WALRUS "For You" rail (auto-hides when WALRUS is unset) ── */}
          <ForYouRail />

          {/* ── Explore by genre — leads the page; genres are the primary way
              in, with matching curated lists surfaced as "sublists" once a
              genre is picked. ── */}
          <GenreExplorer genres={genres} lists={curatedLists} inLibrary={inLibrary} addProp={addProp} shelfStatusProp={shelfStatusProp} t={t} />

          {/* ── Community curated lists ── */}
          <CuratedListsRail lists={curatedLists} />

          {/* ── Universes (franchises) — shared catalog groupings ── */}
          <UniversesRail universes={universes} t={t} />

          {/* ── Popular reviews — most-liked / discussed, home page for signed-out visitors ── */}
          {typeFilter === 'all' && <PopularReviews />}

          {/* ── Trending — a compact list with covers, distinct from the card rails ── */}
          <TrendingList title={t('trendingNow')} items={trending} statusOf={statusOf} onStatusChange={handleStatusChange} />

          {/* ── Popular people + their works ── */}
          <PeopleSpotlights creators={creators} t={t} />

          {/* ── Just added ── */}
          <Row title={t('newestAdditions')} icon={<IoSparklesOutline className="h-4 w-4 text-nonsprimaryfocus" />} items={newest} inLibrary={inLibrary} addProp={addProp} shelfStatusProp={shelfStatusProp} />

          {typeFilter === 'all' && (
            <>
              <Row title={t('newestBooks')} items={newestBooks} inLibrary={inLibrary} addProp={addProp} shelfStatusProp={shelfStatusProp} />
              <Row title={t('newestMovies')} items={newestMovies} inLibrary={inLibrary} addProp={addProp} shelfStatusProp={shelfStatusProp} />
            </>
          )}

          <Row title={t('newReleases')} items={newReleases} inLibrary={inLibrary} addProp={addProp} shelfStatusProp={shelfStatusProp} />

          {typeFilter === 'all' && spotlights && (
            <>
              <Row title={t('popularBooks')} items={spotlights.book} inLibrary={inLibrary} addProp={addProp} shelfStatusProp={shelfStatusProp} />
              <Row title={t('popularFilms')} items={spotlights.movie} inLibrary={inLibrary} addProp={addProp} shelfStatusProp={shelfStatusProp} />
              <Row title={t('popularSeries')} items={spotlights.series} inLibrary={inLibrary} addProp={addProp} shelfStatusProp={shelfStatusProp} />
            </>
          )}
        </div>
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
          setShelfStatus((prev) => new Map(prev).set(it.id, 'done'))
          setAdded((prev) => new Set(prev).add(it.id))
        }}
      />

      {/* Signed-out visitors browse a long page: a way back to the top */}
      {!authLoading && !isAuthenticated && <ScrollToTop />}
    </Layout>
  )
}

// ── Cinematic hero carousel (TMDB/IMDb style) ──────────────────────────────────
// A full-bleed banner whose backdrop is the featured cover, blurred and faded
// into the page background so it reads as one surface. Auto-advances through the
// top titles; dots + arrows for manual control.
function HeroCarousel({
  items, canAdd, statusOf, onStatusChange, t,
}: {
  items: CatalogItem[]
  canAdd: boolean
  statusOf: (it: CatalogItem) => ShelfStatus | null
  onStatusChange: (it: CatalogItem, status: ShelfStatus) => void
  t: Translate
}) {
  const { openLogin } = useLoginModal()
  const [idx, setIdx] = useState(0)
  const [paused, setPaused] = useState(false)
  const count = items.length

  useEffect(() => {
    if (count <= 1 || paused) return
    const id = setInterval(() => setIdx((i) => (i + 1) % count), 6500)
    return () => clearInterval(id)
  }, [count, paused])

  if (count === 0) return null
  const active = idx % count
  const item = items[active]
  const go = (n: number) => setIdx((n + count) % count)

  return (
    <section
      className="relative mb-8 overflow-hidden rounded-2xl border border-[var(--border-subtle)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Blurred backdrop that melts into the page. */}
      <div className="absolute inset-0">
        {item.coverUrl && (
          <img key={item.id} src={item.coverUrl} alt="" className="h-full w-full scale-125 object-cover opacity-35 blur-2xl transition-opacity duration-700" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/85 to-[var(--bg)]/45" />
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--bg)] via-[var(--bg)]/60 to-transparent" />
      </div>

      <div className="relative flex items-center gap-4 p-4 sm:gap-6 sm:p-5">
        <Link
          to={mediaPath(item)}
          className="group relative aspect-[2/3] w-24 flex-shrink-0 overflow-hidden rounded-[5px] bg-[var(--container-2)] shadow-xl transition-transform hover:scale-[1.02] sm:w-32"
        >
          <BookCover url={item.coverUrl} title={item.title} author={item.author} alt={item.title} loading="eager" />
          <TypeBadge type={item.type} />
        </Link>

        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="line-clamp-2 text-lg font-bold leading-tight tracking-tight text-[var(--text)] sm:text-2xl">
            <Link to={mediaPath(item)} className="hover:underline">{item.title}</Link>
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)] sm:text-sm">
            <span className="font-medium text-[var(--text)]">{typeWord(t, item.type)}</span>
            {item.year && (<><span className="text-[var(--border-strong)]">·</span><span>{item.year}</span></>)}
            {creditOf(item) && (<><span className="text-[var(--border-strong)]">·</span><span className="truncate">{creditOf(item)}</span></>)}
            {item.communityRating > 0 && (
              <span className="flex items-center gap-1 font-semibold text-[var(--text)]">
                <IoStar className="h-3.5 w-3.5 text-nonsprimaryfocus" />{item.communityRating.toFixed(1)}
              </span>
            )}
          </div>

          {item.description && (
            <p className="mt-2 hidden max-w-2xl text-xs leading-5 text-[var(--text-muted)] sm:line-clamp-2 sm:text-sm">{item.description}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {canAdd ? (
                <div className="flex h-9 max-w-full items-center">
                  <ShelfStatusBar
                    item={shelfItemOf(item)}
                    currentStatus={statusOf(item)}
                    onStatusChange={(status) => onStatusChange(item, status)}
                    variant="button"
                  />
                </div>
              ) : (
                <button
                  onClick={() => openLogin('shelf')}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-nonsprimary px-3.5 text-xs font-semibold text-white hover:bg-nonsprimaryfocus sm:text-sm"
                >
                  <IoLogInOutline className="h-4 w-4" />{t('signInToAdd')}
                </button>
              )}
              <Link
                to={mediaPath(item)}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]/60 px-3.5 text-xs font-semibold text-[var(--text)] backdrop-blur-sm transition-colors hover:border-[var(--border)] sm:text-sm"
              >
                {t('viewDetails')}
                <IoArrowForward className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Compact inline carousel controls */}
            {count > 1 && (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  {items.map((it, i) => (
                    <button
                      key={it.id}
                      onClick={() => setIdx(i)}
                      aria-label={`Slide ${i + 1}`}
                      className={`h-1.5 rounded-full transition-all ${i === active ? 'w-5 bg-nonsprimary' : 'w-1.5 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]'}`}
                    />
                  ))}
                </div>
                <div className="hidden items-center gap-1 sm:flex">
                  <button
                    onClick={() => go(active - 1)}
                    aria-label="Previous"
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg)]/60 text-[var(--text-muted)] backdrop-blur-sm transition-colors hover:bg-[var(--bg)] hover:text-[var(--text)]"
                  >
                    <IoChevronBack className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => go(active + 1)}
                    aria-label="Next"
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg)]/60 text-[var(--text-muted)] backdrop-blur-sm transition-colors hover:bg-[var(--bg)] hover:text-[var(--text)]"
                  >
                    <IoChevronForward className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

// A horizontal scroll row of catalog cards. `addProp` returns an add handler for
// signed-in users (undefined ⇒ no add button). An optional `icon` sits before
// the title.
function Row({
  title, icon, items, showReason, inLibrary, addProp, shelfStatusProp,
}: {
  title: string
  icon?: React.ReactNode
  items: CatalogItem[]
  showReason?: boolean
  inLibrary: (it: CatalogItem) => boolean
  addProp: (it: CatalogItem) => (() => void) | undefined
  shelfStatusProp: (it: CatalogItem) => { current: ShelfStatus | null; onChange: (status: ShelfStatus) => void } | undefined
}) {
  if (items.length === 0) return null
  return (
    <section className="mb-11">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text)]">
        {icon}
        {title}
      </h2>
      <div className="no-scrollbar -mx-1 flex gap-4 overflow-x-auto px-1 pb-1">
        {items.map((it) => (
          <div key={it.id} className="w-32 flex-shrink-0 sm:w-40">
            <CatalogCard
              item={it}
              inLibrary={inLibrary(it)}
              onAdd={addProp(it)}
              shelfStatus={shelfStatusProp(it)}
              showReason={showReason}
            />
          </div>
        ))}
      </div>
    </section>
  )
}

// Trending — a compact vertical list (cover + title/year/type/description per
// row) rather than a card grid, so it reads distinctly from the rails around
// it. Stacks (cover+text, then rating+status) on mobile; one row on sm+.
function TrendingList({
  title, items, statusOf, onStatusChange,
}: {
  title: string
  items: CatalogItem[]
  statusOf: (it: CatalogItem) => ShelfStatus | null
  onStatusChange: (it: CatalogItem, status: ShelfStatus) => void
}) {
  if (items.length === 0) return null
  return (
    <section className="mb-12">
      <h2 className="mb-4 text-lg font-bold tracking-tight text-[var(--text)]">{title}</h2>
      <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
        {items.slice(0, 10).map((it) => (
          <div
            key={it.id}
            className="flex flex-col gap-3 border-b border-[var(--border-subtle)] p-3 transition-colors last:border-0 hover:bg-[var(--surface)] sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 gap-3">
              <Link to={mediaPath(it)} className="relative h-20 w-14 flex-shrink-0 overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--container-2)]">
                <BookCover url={it.coverUrl} title={it.title} author={it.author} alt={it.title} />
                <TypeBadge type={it.type} position="top-1 right-1" size="h-5 w-5" iconSize="h-2.5 w-2.5" />
              </Link>
              <div className="min-w-0 flex-1">
                <Link to={mediaPath(it)} className="block">
                  <p className="truncate text-sm font-semibold text-[var(--text)]">{it.title}</p>
                </Link>

                {/* Add to shelf — directly under the title on mobile; desktop keeps
                    it in the trailing cluster at the end of the row. */}
                <div className="mt-1.5 flex items-center gap-2 sm:hidden">
                  {it.communityRating > 0 && (
                    <span className="flex flex-shrink-0 items-center gap-1 text-xs font-medium text-[var(--text-muted)]">
                      <IoStar className="h-3.5 w-3.5 text-nonsprimaryfocus" />
                      {it.communityRating.toFixed(1)}
                    </span>
                  )}
                  <ShelfStatusBar
                    item={shelfItemOf(it)}
                    currentStatus={statusOf(it)}
                    onStatusChange={(status) => onStatusChange(it, status)}
                    variant="bar"
                  />
                </div>

                <Link to={mediaPath(it)} className="block">
                  <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                    {creditOf(it)}
                    {it.year ? ` · ${it.year}` : ''}
                  </p>
                  {it.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">{it.description}</p>
                  )}
                </Link>
              </div>
            </div>

            <div className="hidden flex-shrink-0 items-center gap-3 sm:flex">
              {it.communityRating > 0 && (
                <span className="flex items-center gap-1 text-xs font-medium text-[var(--text-muted)]">
                  <IoStar className="h-3.5 w-3.5 text-nonsprimaryfocus" />
                  {it.communityRating.toFixed(1)}
                </span>
              )}
              <ShelfStatusBar
                item={shelfItemOf(it)}
                currentStatus={statusOf(it)}
                onStatusChange={(status) => onStatusChange(it, status)}
                variant="button"
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// Popular people — a horizontal rail of bigger-than-life author/director
// cards: a big avatar with their own covers fanned out behind it, floating.
// The first card leads extra-large so the rail reads as a spotlight, not a
// uniform grid. Derived from the catalog pool, so it renders whenever the
// catalog does.
function PeopleSpotlights({ creators, t }: { creators: Creator[]; t: Translate }) {
  if (creators.length === 0) return null
  return (
    <section className="mb-12">
      <div className="mb-1 flex items-center gap-2">
        <IoPeopleOutline className="h-4 w-4 text-nonsprimaryfocus" />
        <h2 className="text-lg font-bold tracking-tight text-[var(--text)]">{t('popularPeople')}</h2>
      </div>
      <p className="mb-4 text-sm text-[var(--text-muted)]">{t('popularPeopleSubtitle')}</p>
      <div className="no-scrollbar -mx-1 flex items-stretch gap-4 overflow-x-auto px-1 pb-2">
        {creators.map((p, i) => (
          <div key={p.key} className={i === 0 ? 'w-64 flex-shrink-0 sm:w-72' : 'w-48 flex-shrink-0 sm:w-56'}>
            <PersonCard person={p} big={i === 0} t={t} />
          </div>
        ))}
      </div>
    </section>
  )
}

function PersonCard({ person, big, t }: { person: Creator; big?: boolean; t: Translate }) {
  const covers = person.works.filter((w) => w.coverUrl).slice(0, 3)
  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] transition-colors hover:border-[var(--border)]">
      {/* Floating covers, fanned out behind the avatar and clipped to the card. */}
      <div className={`relative flex flex-shrink-0 items-center justify-center ${big ? 'h-32' : 'h-24'}`}>
        {covers.map((w, i, arr) => (
          <div
            key={w.id}
            style={{
              transform: `rotate(${(i - (arr.length - 1) / 2) * 14}deg) translateX(${(i - (arr.length - 1) / 2) * (big ? 42 : 28)}px) translateY(${big ? 8 : 5}px)`,
            }}
            className={`absolute overflow-hidden rounded-lg border-2 border-[var(--container)] opacity-70 shadow-lg transition-opacity duration-300 group-hover:opacity-95 ${big ? 'h-24 w-16' : 'h-16 w-11'}`}
          >
            <img src={w.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
          </div>
        ))}
        <div className={`relative z-10 flex-shrink-0 overflow-hidden rounded-full border-4 border-[var(--container)] bg-[var(--container-2)] shadow-xl ${big ? 'h-20 w-20' : 'h-14 w-14'}`}>
          {person.photoUrl ? (
            <img src={person.photoUrl} alt={person.name} loading="lazy" className="h-full w-full object-cover object-top" />
          ) : (
            <BoringAvatar size={big ? 80 : 56} name={person.uuid || person.name} />
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col items-center p-4 pt-2 text-center">
        {person.uuid ? (
          <Link to={`/p/${person.uuid}`} className={`block truncate font-bold text-[var(--text)] hover:text-nonsprimary ${big ? 'text-xl' : 'text-base'}`}>
            {person.name}
          </Link>
        ) : (
          <p className={`truncate font-bold text-[var(--text)] ${big ? 'text-xl' : 'text-base'}`}>{person.name}</p>
        )}
        <div className="mt-1 flex items-center justify-center gap-1.5 text-xs text-[var(--text-muted)]">
          <span className="font-medium text-[var(--text)]">{roleLabel(t, person.role)}</span>
          <span>·</span>
          <span>{t('nWorks', { n: person.works.length })}</span>
        </div>
        {person.uuid && (
          <Link
            to={`/p/${person.uuid}`}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-nonsprimaryfocus hover:underline"
          >
            {t('viewProfile')}
            <IoArrowForward className="h-3 w-3" />
          </Link>
        )}
      </div>
    </div>
  )
}

// Community curated lists — Goodreads-style Listopia rail. The lead card runs
// bigger and taller than the rest, and every card's covers float as a fanned
// stack rather than tiling edge-to-edge, so it reads as a shelf of things
// someone put together, not another catalog grid.
function CuratedListsRail({ lists }: { lists: CuratedListDiscoverEntry[] }) {
  if (lists.length === 0) return null
  return (
    <section className="mb-11">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text)]">
        <IoLayersOutline className="h-4 w-4 text-nonsprimaryfocus" />
        Curated lists
      </h2>
      <div className="no-scrollbar -mx-1 flex items-stretch gap-4 overflow-x-auto px-1 pb-1">
        {lists.map((l, i) => (
          <div key={l.id} className={i === 0 ? 'w-64 flex-shrink-0 sm:w-72' : 'w-44 flex-shrink-0 sm:w-52'}>
            <ListCard list={l} big={i === 0} />
          </div>
        ))}
      </div>
    </section>
  )
}

// Lists tab — every public list in one place: the site's official lists first,
// then the most substantial community ones.
function ListsTab({
  official,
  community,
  loading,
  onCreate,
  t,
}: {
  official: CuratedListDiscoverEntry[]
  community: CuratedListDiscoverEntry[]
  loading: boolean
  onCreate: () => void
  t: Translate
}) {
  const createButton = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-[var(--text-muted)]">{t('listsPageSubtitle')}</p>
      <button
        onClick={onCreate}
        className="flex flex-shrink-0 items-center gap-1.5 rounded-xl bg-nonsprimary px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-nonsprimaryfocus"
      >
        <IoAdd className="h-4 w-4" />
        {t('listsNewList')}
      </button>
    </div>
  )
  if (loading) {
    return (
      <div>
        {createButton}
        <div className="grid animate-pulse grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-[4/5] rounded-2xl bg-[var(--container-2)]" />
          ))}
        </div>
      </div>
    )
  }
  if (official.length === 0 && community.length === 0) {
    return (
      <div>
        {createButton}
        <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t('noListsYet')}</p>
      </div>
    )
  }
  const grid = (items: CuratedListDiscoverEntry[]) => (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((l) => (
        <ListCard key={l.id} list={l} />
      ))}
    </div>
  )
  return (
    <div>
      {createButton}
      {official.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text)]">
            <IoLayersOutline className="h-4 w-4 text-nonsprimaryfocus" />
            {t('officialLists')}
          </h2>
          {grid(official)}
        </section>
      )}
      {community.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text)]">
            <IoLayersOutline className="h-4 w-4 text-nonsprimaryfocus" />
            {t('curatedLists')}
          </h2>
          {grid(community)}
        </section>
      )}
    </div>
  )
}

// Universes — shared-catalog franchises (Marvel/Wizarding World-style groupings
// of series and standalone works), shown as a fanned-cover tile (same visual
// language as curated lists), using a preview of member covers from the API.
function UniversesRail({ universes, t }: { universes: Franchise[]; t: Translate }) {
  if (universes.length === 0) return null
  return (
    <section className="mb-12">
      <div className="mb-1 flex items-center gap-2">
        <IoPlanetOutline className="h-4 w-4 text-nonsprimaryfocus" />
        <h2 className="text-lg font-bold tracking-tight text-[var(--text)]">{t('universesTitle')}</h2>
      </div>
      <p className="mb-4 text-sm text-[var(--text-muted)]">{t('universesSubtitle')}</p>
      <div className="no-scrollbar -mx-1 flex items-stretch gap-4 overflow-x-auto px-1 pb-1">
        {universes.map((f) => (
          <UniverseCard key={f.uuid} franchise={f} />
        ))}
      </div>
    </section>
  )
}

function UniverseCard({ franchise }: { franchise: Franchise }) {
  const covers = (franchise.cover_urls ?? []).slice(0, 4)
  return (
    <Link
      to={`/franchise/${franchise.uuid}`}
      className="group relative flex aspect-[3/4] w-64 flex-shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-gradient-to-br from-[var(--primary-soft)] via-[var(--container-2)] to-[var(--container-2)] transition-transform hover:-translate-y-1 sm:w-72"
    >
      {/* Floating, fanned covers — same visual language as a curated list's tile. */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        {covers.length > 0 ? (
          covers.map((c, i, arr) => (
            <div
              key={i}
              style={{
                transform: `rotate(${(i - (arr.length - 1) / 2) * 9}deg) translateX(${(i - (arr.length - 1) / 2) * 26}px)`,
                zIndex: i,
              }}
              className="absolute h-32 w-20 overflow-hidden rounded-lg border-2 border-[var(--container)] shadow-xl transition-transform duration-300 group-hover:scale-105 sm:h-40 sm:w-28"
            >
              <img src={c} alt="" loading="lazy" className="h-full w-full object-cover" />
            </div>
          ))
        ) : (
          <IoPlanetOutline className="h-12 w-12 text-[var(--text-muted)]" />
        )}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
      <div className="relative mt-auto p-3">
        <p className="truncate text-xl font-semibold text-white">{franchise.name}</p>
        {typeof franchise.count === 'number' && franchise.count > 0 && (
          <p className="mt-1 text-xs text-white/70">{franchise.count} work{franchise.count !== 1 ? 's' : ''}</p>
        )}
      </div>
    </Link>
  )
}

// Explore by genre — the page's lead-in. "All" shows a bento collage of
// genre tiles (mixed sizes, floating covers) rather than a uniform grid;
// picking a genre swaps in its full item grid plus any curated lists tagged
// with that genre ("sublists" — Listopia-by-genre).
function GenreExplorer({
  genres, lists, inLibrary, addProp, shelfStatusProp, t,
}: {
  genres: { genre: string; items: CatalogItem[] }[]
  lists: CuratedListDiscoverEntry[]
  inLibrary: (it: CatalogItem) => boolean
  addProp: (it: CatalogItem) => (() => void) | undefined
  shelfStatusProp: (it: CatalogItem) => { current: ShelfStatus | null; onChange: (status: ShelfStatus) => void } | undefined
  t: Translate
}) {
  const [selected, setSelected] = useState<string | null>(null)
  if (genres.length === 0) return null

  const active = selected ? genres.find((g) => g.genre === selected) : null
  const sublists = selected ? lists.filter((l) => l.genres?.includes(selected)) : []

  return (
    <section className="mb-12">
      <h2 className="mb-1 text-lg font-bold tracking-tight text-[var(--text)]">{t('exploreByGenre')}</h2>
      <p className="mb-4 text-sm text-[var(--text-muted)]">{t('exploreByGenreSubtitle')}</p>

      {/* Genre pills. */}
      <div className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
        <GenrePill label={t('allGenres')} active={selected === null} onClick={() => setSelected(null)} />
        {genres.map((g) => (
          <GenrePill key={g.genre} label={g.genre} count={g.items.length} active={selected === g.genre} onClick={() => setSelected(g.genre)} />
        ))}
      </div>

      {active ? (
        <div>
          <div className="grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-6">
            {active.items.slice(0, 18).map((it) => (
              <CatalogCard
                key={it.id}
                item={it}
                inLibrary={inLibrary(it)}
                onAdd={addProp(it)}
                shelfStatus={shelfStatusProp(it)}
              />
            ))}
          </div>

          {/* Sublists — curated lists tagged with this genre. */}
          {sublists.length > 0 && (
            <div className="mt-8">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                <IoLayersOutline className="h-3.5 w-3.5 text-nonsprimaryfocus" />
                Lists in {active.genre}
              </h3>
              <div className="no-scrollbar -mx-1 flex gap-4 overflow-x-auto px-1 pb-1">
                {sublists.map((l) => (
                  <div key={l.id} className="w-44 flex-shrink-0 sm:w-52">
                    <ListCard list={l} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        // Bento collage — the first tile leads bigger (2×2), the second is
        // tall (1×2), the rest fill in at the regular size.
        <div className="grid auto-rows-[132px] grid-cols-2 gap-4 sm:auto-rows-[150px] sm:grid-cols-4">
          {genres.slice(0, 7).map((g, i) => (
            <GenreCard
              key={g.genre}
              genre={g.genre}
              items={g.items}
              tint={i}
              big={i === 0}
              className={i === 0 ? 'col-span-2 row-span-2' : i === 1 ? 'row-span-2' : ''}
              onClick={() => setSelected(g.genre)}
              t={t}
            />
          ))}
        </div>
      )}
    </section>
  )
}

function GenrePill({ label, count, active, onClick }: { label: string; count?: number; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
        active
          ? 'border-[var(--border-strong)] bg-[var(--surface-active)] text-[var(--text)]'
          : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--border)] hover:text-[var(--text)]'
      }`}
    >
      {label}
      {count != null && <span className="text-[var(--text-muted)]">{count}</span>}
    </button>
  )
}

// A rotating set of tints so the genre tiles feel curated (Goodreads/TMDB).
const GENRE_TINTS = [
  'from-rose-500/30', 'from-amber-500/30', 'from-emerald-500/30', 'from-sky-500/30',
  'from-violet-500/30', 'from-fuchsia-500/30', 'from-cyan-500/30', 'from-orange-500/30',
]

// A genre "cover" — a fanned, floating stack of the genre's own covers over a
// tinted gradient (not a tiled collage), with the name and count overlaid.
// Clicking selects the genre. `big` (the bento layout's lead tile) gets a
// larger stack and much bigger type.
function GenreCard({
  genre, items, tint, big, className, onClick, t,
}: {
  genre: string
  items: CatalogItem[]
  tint: number
  big?: boolean
  className?: string
  onClick: () => void
  t: Translate
}) {
  const covers = items.filter((i) => i.coverUrl).slice(0, big ? 5 : 3)
  return (
    <button
      onClick={onClick}
      className={`group relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-gradient-to-br ${GENRE_TINTS[tint % GENRE_TINTS.length]} to-[var(--container-2)] text-left transition-transform hover:-translate-y-0.5 hover:border-[var(--border)] ${className ?? ''}`}
    >
      <div className="absolute inset-0 flex items-center justify-center">
        {covers.map((c, i, arr) => (
          <div
            key={c.id}
            style={{
              transform: `rotate(${(i - (arr.length - 1) / 2) * 10}deg) translateX(${(i - (arr.length - 1) / 2) * (big ? 46 : 24)}px) translateY(${Math.abs(i - (arr.length - 1) / 2) * (big ? 10 : 6)}px)`,
              zIndex: i,
            }}
            className={`absolute overflow-hidden rounded-lg border-2 border-black/10 shadow-xl transition-transform duration-300 group-hover:scale-105 ${big ? 'h-32 w-24 sm:h-40 sm:w-28' : 'h-16 w-11 sm:h-20 sm:w-14'}`}
          >
            <BookCover url={c.coverUrl} title={c.title} author={c.author} />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-3">
        <p className={`truncate font-bold text-white ${big ? 'text-2xl' : 'text-sm'}`}>{genre}</p>
        <p className="text-xs text-white/70">{t('nWorks', { n: items.length })}</p>
      </div>
    </button>
  )
}

// One community challenge — title/description, its scope chips (type + goal),
// a progress bar once the viewer has joined, and a join/leave action.
function ChallengeCard({
  challenge, onJoin, onLeave, t, viewer, friendMap,
}: {
  challenge: Challenge
  onJoin: (c: Challenge) => void
  onLeave: (c: Challenge) => void
  t: Translate
  /** The signed-in viewer, so their own avatar can lead the stack when joined. */
  viewer: ChallengeViewer | null
  /** nons user id -> display info, so friends who joined sort right after "you". */
  friendMap: Map<number, Activity['user']>
}) {
  const goalText = goalLabel(t, challenge)
  const hasProgress = challenge.joined && typeof challenge.target === 'number' && challenge.target > 0
  const pct = hasProgress ? Math.min(100, Math.round(((challenge.progress ?? 0) / challenge.target!) * 100)) : 0
  const completed = challenge.joined && (challenge.completed_at ?? 0) > 0
  // A private ("personal only") challenge can only be joined by its creator,
  // who is auto-joined at creation — so no join action is shown to others.
  const isOwner = !!viewer && viewer.id === challenge.created_by
  const canJoin = !challenge.private || isOwner
  // A goal challenge (the yearly reading challenge) isn't "joined" with a
  // shared button — each reader sets their own number on the challenge page.
  const goal = isGoalChallenge(challenge)
  const hasGoalSet = challenge.joined && (challenge.target ?? 0) > 0

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/challenge/${challenge.uuid}`} className="block truncate text-base font-semibold text-[var(--text)] hover:text-nonsprimary hover:underline">
            {challengeTitle(t, challenge)}
          </Link>
          {challenge.creator_name && (
            <p className="truncate text-xs text-[var(--text-muted)]">{t('byCreator', { name: challenge.creator_name })}</p>
          )}
        </div>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          {challenge.official && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary-soft)] px-2.5 py-1 text-[11px] font-medium text-nonsprimary">
              <IoRibbonOutline className="h-3 w-3" />
              {t('challengeOfficialBadge')}
            </span>
          )}
          {challenge.private && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
              <IoLockClosedOutline className="h-3 w-3" />
              {t('challengePrivateBadge')}
            </span>
          )}
          {completed && (
            <span className="rounded-full px-2.5 py-1 text-[11px] font-medium" style={{ backgroundColor: '#3ec98a22', color: '#3ec98a' }}>
              {t('challengeCompleted')}
            </span>
          )}
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
            {t('nParticipants', { n: challenge.participants })}
          </span>
        </div>
      </div>

      {challenge.description && (
        <p className="line-clamp-2 text-sm text-[var(--text-muted)]">{challenge.description}</p>
      )}

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
        {challenge.media_type && (
          <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5">{typeWord(t, challenge.media_type)}</span>
        )}
        {!goal && (
          <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5">{t('goal')}: {goalText}</span>
        )}
        {challenge.conditions.map((cond, i) => {
          const text = conditionText(t, cond)
          const chipCls = 'rounded-full border border-[var(--border-subtle)] px-2 py-0.5'
          return cond.href ? (
            <Link key={i} to={cond.href} className={`${chipCls} text-nonsprimary hover:underline`}>
              {text}
            </Link>
          ) : (
            <span key={i} className={chipCls}>{text}</span>
          )
        })}
      </div>

      <ChallengeAvatarStack challenge={challenge} viewer={viewer} friendMap={friendMap} />

      {hasProgress && (
        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{challenge.progress ?? 0} / {challenge.target}</span>
            <span className="font-semibold text-nonsprimary">{pct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--container-2)]">
            <div className="h-full rounded-full bg-nonsprimary transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {goal ? (
        <Link
          to={`/challenge/${challenge.uuid}`}
          className={`mt-auto flex h-9 items-center justify-center rounded-lg text-sm font-medium transition-colors ${
            hasGoalSet
              ? 'border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]'
              : 'bg-nonsprimary text-white hover:bg-nonsprimaryfocus'
          }`}
        >
          {hasGoalSet ? t('changeGoal') : t('setGoal')}
        </Link>
      ) : (
        canJoin && (
          <button
            onClick={() => (challenge.joined ? onLeave(challenge) : onJoin(challenge))}
            className={`mt-auto h-9 rounded-lg text-sm font-medium transition-colors ${
              challenge.joined
                ? 'border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]'
                : 'bg-nonsprimary text-white hover:bg-nonsprimaryfocus'
            }`}
          >
            {challenge.joined ? t('leaveChallenge') : t('joinChallenge')}
          </button>
        )
      )}
    </div>
  )
}
