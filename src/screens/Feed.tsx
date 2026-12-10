'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from '@/lib/router'
import Layout from '../components/layout/Layout'
import MobileHeaderRow from '../components/layout/MobileHeaderRow'
import ActivityCard from '@/components/feed/ActivityCard'
import PostCard from '@/components/feed/PostCard'
import PostComposer from '@/components/feed/PostComposer'
import BecauseYouLikedRail from '@/components/feed/BecauseYouLikedRail'
import ForYouRail from '@/components/discover/ForYouRail'
import ChallengeActivityCard from '@/components/challenges/ChallengeActivityCard'
import BingoActivityCard from '@/components/bingo/BingoActivityCard'
import HomeBubble from '@/components/feed/HomeBubble'
import ProgressModal from '@/components/reading/ProgressModal'
import FinishModal from '@/components/reading/FinishModal'
import DnfModal from '@/components/reading/DnfModal'
import { libraryService } from '../services/libraryService'
import { activityService, getForYouActivity, getPost } from '../services/activityService'
import { challengeService } from '../services/challengeService'
import { isYearlyReadingGoal, challengeYear } from '../lib/challenge'
import type { Activity, ActivityPage } from '../services/activityService'
import BoringAvatar from '@/components/ui/BoringAvatar'
import Pagination from '@/components/ui/Pagination'
import { getCommentCounts } from '../services/commentService'
import type { CatalogItem } from '../services/catalogService'
import { discoverService } from '../services/discoverService'
import type { Spotlights } from '../services/discoverService'
import { listService } from '../services/listService'
import type { MediaItem, Challenge, CuratedListDiscoverEntry } from '../types'
import { useLanguage } from '../contexts/LanguageContext'
import { useAuth } from '../contexts/AuthContext'
import { usePreferences, type FeedBlock } from '../contexts/PreferencesContext'
import { STATUS_COLOR } from '../lib/shelf'
import type { ShelfStatus } from '../types'
import { mediaPath } from '../lib/paths'
import { isHorizon } from '../lib/horizon'
import {
  IoPeopleOutline, IoArrowForward, IoLinkOutline,
  IoCheckmark, IoBookOutline, IoSettingsOutline, IoBulb, IoSparklesOutline, IoTimeOutline,
} from 'react-icons/io5'
import ShelfStatusBar from '@/components/media/ShelfStatusBar'
import TypeBadge from '@/components/badges/TypeBadge'
import { ActivityCardSkeleton } from '@/components/ui/Skeletons'
import FeedSettingsModal from '@/components/settings/FeedSettingsModal'
import {
  PopularNowRail, NewReleasesRail, ListsRail, FriendPicksRail, RailSkeleton, friendPicksFrom,
} from '@/components/feed/FeedDiscoverBlocks'
import BookCover from '@/components/media/BookCover'

// Friends-activity is paginated server-side; this many cards per page.
const ACTIVITY_PER_PAGE = 20

// Coarse day buckets for grouping the activity feed. `at` is Unix seconds.
type DayBucket = 'today' | 'week' | 'earlier'
const BUCKET_LABEL: Record<DayBucket, string> = { today: 'groupToday', week: 'groupThisWeek', earlier: 'groupEarlier' }
function dayBucket(at: number): DayBucket {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const ms = at * 1000
  if (ms >= startOfToday) return 'today'
  if (ms >= startOfToday - 6 * 86400000) return 'week'
  return 'earlier'
}

// Discovery rails are slotted into the activity stream after these many cards
// (1-based), in order — so the first page reads post, post, rail, post, ….
const DISCOVER_INSERT_AFTER = [2, 6, 10, 14]
// On the For you tab the personal "For you" rail takes the slot after the first
// posts, so the discovery rails shift down by this many cards.
const FOR_YOU_INSERT_AFTER = 2
type FeedTab = 'foryou' | 'friends'
type DiscoverBlockId = 'popular' | 'friends' | 'releases' | 'lists'

// One flat row of the rendered activity stream.
type StreamRow =
  | { kind: 'divider'; bucket: DayBucket }
  | { kind: 'card'; a: Activity }
  | { kind: 'block'; id: DiscoverBlockId }
  | { kind: 'foryou' }

export default function FeedPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { feedBlocks, feedDefaultTab, feedOrder, setFeedOrder, feedPrefsReady } = usePreferences()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  // ?post= is a post's uuid (older links carry the numeric id — both match).
  const focusPost = searchParams.get('post') || null
  // ?tab= picks the tab explicitly; without it the user's default tab applies.
  const tabParam = searchParams.get('tab')
  const tab: FeedTab = tabParam === 'friends' || tabParam === 'foryou' ? tabParam : feedDefaultTab
  // Zero-based, mirrors ?page= (1-based, param omitted on page 1) — same
  // convention as Library.tsx so back/forward and deep-links to a given
  // page work without extra client state.
  const activityPage = Math.max(1, Number(searchParams.get('page') || '1')) - 1
  const [items, setItems] = useState<MediaItem[]>([])
  const [activity, setActivity] = useState<Activity[]>([])
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [activityTotal, setActivityTotal] = useState(0)
  // Bumped to force a refetch of the current activity page (e.g. after
  // finishing a book) even when activityPage itself hasn't changed.
  const [activityRefreshKey, setActivityRefreshKey] = useState(0)
  const [activityLoading, setActivityLoading] = useState(false)
  const [activityLoaded, setActivityLoaded] = useState(false)
  // Which tab the cards in `activity` belong to — until it matches `tab` the list shows skeletons, not the other tab's cards.
  const [loadedTab, setLoadedTab] = useState<FeedTab | null>(null)
  const [finishItem, setFinishItem] = useState<MediaItem | null>(null)
  const [dnfItem, setDnfItem] = useState<MediaItem | null>(null)
  // The viewer's yearly reading challenge, shown as the last card in the
  // in-progress row once they've set a goal for the current year.
  const [readingChallenge, setReadingChallenge] = useState<Challenge | null>(null)
  // A few catalog-wide trending picks for the "Talked about" block — fetched
  // once on mount, independent of the library/activity fetches above.
  const [trending, setTrending] = useState<CatalogItem[]>([])
  // Data behind the discovery rails woven into the activity stream — fetched
  // once on mount; null until it lands.
  const [discover, setDiscover] = useState<{
    spotlights: Spotlights
    releases: CatalogItem[]
    lists: CuratedListDiscoverEntry[]
  } | null>(null)
  // The post a ?post= link points at, fetched on its own so it can be shown
  // even when it isn't on the loaded page of the feed.
  const [focusedPost, setFocusedPost] = useState<Activity | null>(null)
  const activityRef = useRef<HTMLElement>(null)
  const focusCardRef = useRef<HTMLDivElement>(null)

  const me = useMemo(
    () => (user ? { id: user.id, name: user.name || user.username, handle: user.username, uuid: user.uuid, avatar: user.avatar_url, role: user.role, horizon: isHorizon(user.horizon) } : null),
    [user],
  )

  // Apply a fetched activity page + fetch its cards' comment counts (one batched
  // call, keyed by post id).
  const applyActivity = useCallback((res: ActivityPage) => {
    setActivity(res.items)
    setActivityTotal(res.total)
    getCommentCounts(res.items.map((a) => a.postId))
      .then((counts) => setCommentCounts((prev) => ({ ...prev, ...counts })))
      .catch(() => {})
  }, [])

  // Library items — fetched once per sign-in. Doesn't touch the URL, so a
  // deep-link like /feed?page=3 lands on page 3 instead of getting reset.
  useEffect(() => {
    if (!me) return
    setLoading(true)
    libraryService.getItems().then((lib) => {
      setItems(lib)
      setLoading(false)
    })
  }, [me])

  // The current year's reading challenge — kept separate from the library fetch
  // so it can refresh with the feed (finishing a book moves progress). Shown in
  // the in-progress row either as live progress (goal set) or a "join" nudge.
  useEffect(() => {
    if (!me) return
    let cancelled = false
    const year = new Date().getFullYear()
    challengeService.listChallenges().then((all) => {
      if (cancelled) return
      setReadingChallenge(all.find((c) => isYearlyReadingGoal(c, year)) ?? null)
    })
    return () => { cancelled = true }
  }, [me, activityRefreshKey])

  useEffect(() => {
    if (!me) return
    discoverService.trending().then((items) => setTrending(items.slice(0, 5)))
  }, [me])

  useEffect(() => {
    if (!me || !feedBlocks.discover) return
    let cancelled = false
    Promise.all([
      discoverService.spotlights(),
      discoverService.newReleases(),
      listService.discoverLists(8).catch(() => [] as CuratedListDiscoverEntry[]),
    ]).then(([spotlights, releases, lists]) => {
      if (!cancelled) setDiscover({ spotlights, releases: releases.slice(0, 12), lists })
    })
    return () => { cancelled = true }
  }, [me, feedBlocks.discover])

  // Manual refresh (e.g. after finishing a book): reload library items and
  // jump back to activity page 1 so the new event is visible. Always bumps
  // activityRefreshKey so the activity effect below refetches even when the
  // URL was already on page 1 (where the page param itself wouldn't change).
  const load = useCallback(() => {
    if (!me) return
    setLoading(true)
    libraryService.getItems().then((lib) => {
      setItems(lib)
      setLoading(false)
    })
    const next = new URLSearchParams(searchParams)
    next.delete('page')
    setSearchParams(next, { replace: true })
    setActivityRefreshKey((k) => k + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me])

  // The current tab's activity — refetched whenever the URL tab/page param changes (or
  // load() forces a refresh via activityRefreshKey).
  useEffect(() => {
    if (!me || !feedPrefsReady) return
    let cancelled = false
    setActivityLoading(true)
    const request =
      tab === 'friends'
        ? activityService.getFriendsActivity(me, activityPage, ACTIVITY_PER_PAGE, feedOrder)
        : getForYouActivity(me, activityPage, ACTIVITY_PER_PAGE, feedOrder)
    request
      .then((res) => {
        if (cancelled) return
        applyActivity(res)
        setLoadedTab(tab)
      })
      .finally(() => {
        if (!cancelled) {
          setActivityLoading(false)
          setActivityLoaded(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [me, tab, activityPage, activityRefreshKey, applyActivity, feedOrder, feedPrefsReady])

  // Load the ?post= target itself (e.g. from a notification), so it can be pinned
  // to the top of the feed when it isn't on the current page.
  useEffect(() => {
    if (!focusPost || !me) return
    let cancelled = false
    getPost(focusPost).then((p) => {
      if (cancelled || !p) return
      setFocusedPost(p)
      getCommentCounts([p.postId])
        .then((counts) => setCommentCounts((prev) => ({ ...prev, ...counts })))
        .catch(() => {})
    })
    return () => { cancelled = true }
  }, [focusPost, me])

  // The pinned card: only while the URL still points at it and the loaded page
  // doesn't already contain it (then the normal in-list highlight is used).
  const pinnedPost =
    focusPost && focusedPost && (focusedPost.postUuid === focusPost || String(focusedPost.postId) === focusPost) &&
    loadedTab === tab && !activity.some((a) => a.postId === focusedPost.postId)
      ? focusedPost
      : null

  // When arriving via a ?post= deep-link, scroll to and highlight that card.
  useEffect(() => {
    if (!focusPost || loading) return
    const t = setTimeout(() => focusCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150)
    return () => clearTimeout(t)
  }, [focusPost, loading, pinnedPost?.postId])

  // Jump to the top of the feed, then push the chosen page into the URL —
  // the activity effect above owns the actual fetch.
  const goToActivityPage = (page: number) => {
    activityRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    const next = new URLSearchParams(searchParams)
    if (page === 0) next.delete('page')
    else next.set('page', String(page + 1))
    setSearchParams(next, { replace: true })
  }

  // Switch tab: the URL owns it (and resets to page 1).
  const goToTab = (next: FeedTab) => {
    if (next === tab) return
    const params = new URLSearchParams(searchParams)
    params.delete('page')
    // The default tab keeps a clean URL; the other one is spelled out.
    if (next === feedDefaultTab) params.delete('tab')
    else params.set('tab', next)
    setSearchParams(params, { replace: true, scroll: false })
  }

  const activityPageCount = Math.ceil(activityTotal / ACTIVITY_PER_PAGE)

  // The viewer's own library, keyed by catalog id, so each activity card can
  // show their shelf status/rating for that media and let them shelve it.
  const myByMedia = useMemo(() => {
    const m = new Map<number, MediaItem>()
    for (const it of items) m.set(Number(it.id), it)
    return m
  }, [items])

  // Merge a persisted shelf change back into the library state (insert when the
  // item wasn't on the shelf yet), so the card + in-progress row stay in sync.
  const applyShelfChange = useCallback((updated: MediaItem) => {
    setItems((prev) => {
      const i = prev.findIndex((x) => x.id === updated.id)
      if (i === -1) return [...prev, updated]
      const next = [...prev]
      next[i] = updated
      return next
    })
  }, [])

  // One-tap "want to" from a rail poster. Adds to the wishlist and merges the
  // result into the library state, so the tile flips to a check straight away.
  const quickAdd = useCallback(async (it: CatalogItem) => {
    try {
      const added = await libraryService.addItem({
        id: it.id, type: it.type, title: it.title, author: it.author, director: it.director,
        coverUrl: it.coverUrl, year: it.year, genre: it.genre, description: it.description, status: 'wishlist',
      })
      applyShelfChange(added)
    } catch {
      // Left as-is: the tile stays addable so the viewer can retry.
    }
  }, [applyShelfChange])
  const onShelf = useCallback((it: CatalogItem) => myByMedia.has(Number(it.id)), [myByMedia])

  const [progressItem, setProgressItem] = useState<MediaItem | null>(null)
  const openFinish = (it: MediaItem) => setFinishItem(it)
  const openProgress = (it: MediaItem) => setProgressItem(it)
  // Bumped when the progress modal saves, so the in-progress chips/cards refetch.
  const [progressTick, setProgressTick] = useState(0)

  const inProgress = useMemo(() => {
    const active = items.filter((it) => it.status === 'active')
    // Most recently touched (status/progress/rating/etc.) first, so what
    // you're actively working through surfaces above stuff you started once
    // and forgot about.
    active.sort((a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? ''))
    return active
  }, [items])
  const [invited, setInvited] = useState(false)

  // The newest wishlist item — used to nudge starting something when nothing's active.
  const newestWishlist = useMemo(() => {
    const w = items.filter((it) => it.status === 'wishlist')
    w.sort((a, b) => (b.dateAdded ?? '').localeCompare(a.dateAdded ?? ''))
    return w[0] ?? null
  }, [items])

  // Distinct friends who appear in the current activity page — the "pulse" strip.
  const recentFriends = useMemo(() => {
    const seen = new Map<string, { handle: string; name: string; avatarUrl?: string }>()
    for (const a of activity) {
      if (!seen.has(a.user.handle)) seen.set(a.user.handle, { handle: a.user.handle, name: a.user.name, avatarUrl: a.user.avatarUrl })
    }
    return [...seen.values()].slice(0, 14)
  }, [activity])

  const friendPicks = useMemo(() => (tab === 'friends' && loadedTab === 'friends' ? friendPicksFrom(activity, me?.handle) : []), [activity, me, tab, loadedTab])

  // Which discovery rails to show, in order. Empty ones are dropped rather than
  // rendered as blank panels; while the data loads a single skeleton holds the
  // first slot.
  const discoverBlocks = useMemo<DiscoverBlockId[]>(() => {
    if (!feedBlocks.discover) return []
    const ids: DiscoverBlockId[] = []
    // From friends: just the picks drawn from those friends' own activity.
    if (tab === 'friends') {
      if (friendPicks.length >= 2) ids.push('friends')
      return ids
    }
    const sp = discover?.spotlights
    if (!discover || (sp && (sp.book.length || sp.movie.length || sp.series.length))) ids.push('popular')
    if (discover && discover.releases.length > 0) ids.push('releases')
    if (discover && discover.lists.length > 0) ids.push('lists')
    return ids
  }, [feedBlocks.discover, discover, friendPicks, tab])

  const renderDiscoverBlock = (id: DiscoverBlockId) => {
    switch (id) {
      case 'popular':
        return discover
          ? <PopularNowRail spotlights={discover.spotlights} onShelf={onShelf} onAdd={quickAdd} t={t} />
          : <RailSkeleton />
      case 'friends':
        return <FriendPicksRail picks={friendPicks} t={t} />
      case 'releases':
        return discover && <NewReleasesRail items={discover.releases} onShelf={onShelf} onAdd={quickAdd} t={t} />
      case 'lists':
        return discover && <ListsRail lists={discover.lists} t={t} />
    }
  }

  // Time-of-day greeting for the desktop header.
  const greetingKey = (() => {
    const h = new Date().getHours()
    return h < 12 ? 'greetingMorning' : h < 18 ? 'greetingAfternoon' : 'greetingEvening'
  })()

  // Flatten the (filtered) activity page into rows: a divider per day bucket
  // (newest-first order preserved), the cards, and the discovery rails slotted in
  // after fixed card counts. Rails only ride along on the first page, and any
  // that didn't find a slot (a short or filtered page) trail the last card.
  const stream = useMemo<StreamRow[]>(() => {
    const visible = loadedTab === tab ? activity : []
    const blocks = activityPage === 0 ? discoverBlocks : []
    const rows: StreamRow[] = []
    // For you tab, first page: the "For you" rail follows the first posts rather
    // than leading the feed; discovery rails shift down to make room.
    const withForYou = tab === 'foryou' && activityPage === 0
    const insertAfter = withForYou ? DISCOVER_INSERT_AFTER.map((n) => n + FOR_YOU_INSERT_AFTER) : DISCOVER_INSERT_AFTER
    let forYouPlaced = !withForYou
    // A linked post that isn't on this page leads the stream.
    if (pinnedPost) rows.push({ kind: 'card', a: pinnedPost })
    let bucket: DayBucket | null = null
    let cards = 0
    let nextBlock = 0
    for (const a of visible) {
      const b = dayBucket(a.at)
      if (b !== bucket) {
        rows.push({ kind: 'divider', bucket: b })
        bucket = b
      }
      rows.push({ kind: 'card', a })
      cards++
      if (!forYouPlaced && cards === FOR_YOU_INSERT_AFTER) {
        rows.push({ kind: 'foryou' })
        forYouPlaced = true
      }
      if (nextBlock < blocks.length && cards === insertAfter[nextBlock]) {
        rows.push({ kind: 'block', id: blocks[nextBlock++] })
      }
    }
    // A short page (fewer cards than the slot) still gets the rail, after the last card.
    if (!forYouPlaced) rows.push({ kind: 'foryou' })
    while (nextBlock < blocks.length) rows.push({ kind: 'block', id: blocks[nextBlock++] })
    return rows
  }, [activity, activityPage, discoverBlocks, loadedTab, tab, pinnedPost])
  const hasCards = stream.some((r) => r.kind === 'card')
  // Keep the entire feed in its ghost-skeleton state until auth, library items,
  // and the first activity page have all resolved — prevents intermediate pops
  // (PostComposer, InProgressSection, or the invite-friends empty state).
  const isFeedLoading = !me || loading || !activityLoaded

  return (
    <Layout>
      <MobileHeaderRow t={t} />

      {/* Desktop: friends' activity on the left from the very top, your own
          things (in progress, challenge, talked about) in a sticky column on
          the right. Phones: your things first as a swipe row, then the feed. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-8">
      <aside className="min-w-0 lg:sticky lg:top-20 lg:order-2 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto no-scrollbar">
      {/* Currently watching / reading */}
      {!isFeedLoading && (feedBlocks.progress || feedBlocks.challenge || feedBlocks.stats || feedBlocks.trending) && (
        <InProgressSection
          items={inProgress}
          allItems={items}
          userId={user?.id}
          readingChallenge={readingChallenge}
          trending={trending}
          visibleBlocks={feedBlocks}
          onFinish={openFinish}
          onEditProgress={openProgress}
          progressTick={progressTick}
          onStatusChanged={(id, status) =>
            setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)))
          }
          t={t}
        />
      )}

      {/* Nudge to start something when nothing's in progress but the wishlist isn't empty */}
      {!isFeedLoading && inProgress.length === 0 && newestWishlist && (
        <Link
          to={mediaPath(newestWishlist)}
          className="group mb-6 flex items-center gap-3 rounded-2xl bg-[var(--surface)] p-3 transition-colors hover:bg-[var(--surface-hover)] lg:mb-0 lg:mt-3"
        >
          <div className="relative aspect-[2/3] w-10 flex-shrink-0">
            <BookCover url={newestWishlist.coverUrl} title={newestWishlist.title} author={newestWishlist.author} className="h-full w-full rounded-md object-cover" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[var(--text)]">{t('startFromWishlist')}</p>
            <p className="truncate text-xs text-[var(--text-muted)]">{newestWishlist.title}</p>
          </div>
          <IoArrowForward className="h-4 w-4 flex-shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-nonsprimary" />
        </Link>
      )}

      {/* Phones: the same prompt as the desktop header, right under "currently
          reading" (the header row it sits in on desktop is hidden here). */}
      <div className="mb-5 empty:hidden lg:hidden">
        <HomeBubble full hidden={isFeedLoading} />
      </div>

      </aside>

      {/* Friends activity */}
      <section ref={activityRef} className="mt-1 min-w-0 scroll-mt-4 lg:order-1 lg:mt-0">
        {/* Single quiet top line: understated greeting on the left, soft overlapping
            friend avatars + ghost settings icon on the right. */}
        <div className="mb-5 flex items-center justify-between gap-3 px-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            {isFeedLoading ? (
              <div className="h-4 w-36 animate-pulse rounded bg-[var(--surface-active)]" />
            ) : (
              <h1 className="text-sm font-medium text-[var(--text-muted)]">
                {t(greetingKey)}{me?.name ? `, ${me.name}` : ''}
              </h1>
            )}
            <div className="hidden empty:hidden lg:block">
              <HomeBubble hidden={isFeedLoading} />
            </div>
          </div>

          <div className="flex flex-shrink-0 items-center gap-2.5">
            {!isFeedLoading && tab === 'friends' && loadedTab === 'friends' && activityTotal > 0 && recentFriends.length > 0 && (
              <div className="flex items-center -space-x-1.5">
                {recentFriends.slice(0, 6).map((f) => (
                  <Link
                    key={f.handle}
                    to={`/u/${f.handle}`}
                    title={f.name}
                    aria-label={f.name}
                    className="relative flex-shrink-0 overflow-hidden rounded-full ring-2 ring-[var(--bg)] transition-transform hover:z-10 hover:scale-105"
                    style={{ width: 26, height: 26 }}
                  >
                    {f.avatarUrl
                      ? <img src={f.avatarUrl} alt="" className="h-full w-full object-cover" />
                      : <BoringAvatar size={26} name={f.handle} />}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* For you (people you may like + discovery) / From friends (your friends' activity) */}
        {!isFeedLoading && (
          <div className="mb-5 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
          <div role="tablist" className="no-scrollbar flex gap-1 overflow-x-auto">
            {(['foryou', 'friends'] as const).map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => goToTab(k)}
                className={`relative px-3 pb-2.5 pt-1 text-sm font-medium transition-colors ${
                  tab === k ? 'text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {t(k === 'foryou' ? 'feedTabForYou' : 'feedTabFriends')}
                {tab === k && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-nonsprimary" />}
              </button>
            ))}
          </div>
          <div className="mb-1 flex flex-shrink-0 items-center gap-1">
            <button
              onClick={() => setFeedOrder(feedOrder === 'relevance' ? 'chronological' : 'relevance')}
              title={t('feedOrderTitle')}
              aria-label={t('feedOrderTitle')}
              className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
            >
              {feedOrder === 'relevance' ? <IoSparklesOutline className="h-[15px] w-[15px]" /> : <IoTimeOutline className="h-[15px] w-[15px]" />}
              <span className="hidden sm:inline">{t(feedOrder === 'relevance' ? 'feedOrderRelevance' : 'feedOrderChronological')}</span>
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              aria-label={t('settingsTitle')}
              title={t('settingsTitle')}
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
            >
              <IoSettingsOutline className="h-[17px] w-[17px]" />
              </button>
          </div>
          </div>
        )}

        {!isFeedLoading && <PostComposer onPosted={load} />}

        {isFeedLoading || loadedTab !== tab ? (
          <div className="flex flex-col gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <ActivityCardSkeleton key={i} />
            ))}
          </div>
        ) : activityTotal === 0 && tab === 'friends' ? (
          <div className="flex flex-col gap-4">
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-[var(--surface)] px-4 py-12 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary-soft)]">
              <IoPeopleOutline className="h-7 w-7 text-nonsprimary" />
            </div>
            <p className="max-w-sm px-6 text-sm leading-6 text-[var(--text-muted)]">{t('inviteFriends')}</p>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(window.location.origin).then(() => {
                  setInvited(true)
                  setTimeout(() => setInvited(false), 2000)
                }).catch(() => {})
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-nonsprimary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-nonsprimaryfocus"
            >
              {invited ? <IoCheckmark className="h-4 w-4" /> : <IoLinkOutline className="h-4 w-4" />}
              {t(invited ? 'copied' : 'copyInviteLink')}
            </button>
          </div>
          <button
            onClick={() => goToTab('foryou')}
            className="mx-auto text-xs font-medium text-nonsprimary hover:underline"
          >
            {t('feedSeeForYou')}
          </button>
          </div>
        ) : (
          <div className={`animate-fade-up flex flex-col gap-6 transition-opacity ${activityLoading ? 'opacity-60' : ''}`}>
            {!hasCards && (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">{t(tab === 'friends' ? 'noResults' : 'feedForYouEmpty')}</p>
            )}
            {stream.map((row) => {
              if (row.kind === 'divider') {
                // Whisper-quiet day label — no pill box or heavy rule.
                return (
                  <p key={`day-${row.bucket}`} className="px-0.5 pt-1 text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]/60">
                    {t(BUCKET_LABEL[row.bucket])}
                  </p>
                )
              }
              if (row.kind === 'foryou') return <ForYouRail key="foryou-rail" />
              if (row.kind === 'block') {
                return <div key={`block-${row.id}`} className="empty:hidden">{renderDiscoverBlock(row.id)}</div>
              }
              const a = row.a
              const isFocused = focusPost != null && (a.postUuid === focusPost || String(a.postId) === focusPost)
              const onDeleted = (postId: number) => {
                setActivity((prev) => prev.filter((x) => x.postId !== postId))
                setFocusedPost((p) => (p?.postId === postId ? null : p))
                if (activity.some((x) => x.postId === postId)) setActivityTotal((n) => Math.max(0, n - 1))
              }
              const onCountChange = (postId: number, n: number) =>
                setCommentCounts((m) => ({ ...m, [String(postId)]: n }))
              return (
                <div
                  key={a.id}
                  ref={isFocused ? focusCardRef : undefined}
                  className={isFocused ? 'ring-2 ring-nonsprimary/60 rounded-2xl' : undefined}
                >
                  {a.type === 'post' ? (
                    <PostCard
                      a={a}
                      commentCount={commentCounts[String(a.postId)] ?? 0}
                      myByMedia={myByMedia}
                      openComments={isFocused}
                      onShelfChange={applyShelfChange}
                      onDeleted={onDeleted}
                      onCountChange={onCountChange}
                    />
                  ) : a.bingo ? (
                    <BingoActivityCard
                      a={a}
                      commentCount={commentCounts[String(a.postId)] ?? 0}
                      openComments={isFocused}
                      onDeleted={onDeleted}
                      onCountChange={onCountChange}
                    />
                  ) : a.type === 'challenge_joined' ? (
                    <ChallengeActivityCard
                      a={a}
                      commentCount={commentCounts[String(a.postId)] ?? 0}
                      openComments={isFocused}
                      onDeleted={onDeleted}
                      onCountChange={onCountChange}
                    />
                  ) : (
                    <ActivityCard
                      a={a}
                      commentCount={commentCounts[String(a.postId)] ?? 0}
                      myItem={myByMedia.get(a.mediaId)}
                      openComments={isFocused}
                      onShelfChange={applyShelfChange}
                      onDeleted={onDeleted}
                      onCountChange={onCountChange}
                    />
                  )}
                </div>
              )
            })}
            <Pagination
              currentPage={activityPage + 1}
              totalPages={activityPageCount}
              onPageChange={(p) => goToActivityPage(p - 1)}
              t={t}
            />
          </div>
        )}
      </section>
      </div>

      <ProgressModal
        isOpen={!!progressItem}
        item={progressItem}
        customPages={progressItem?.customPages}
        onCustomPagesChange={(pages) =>
          setProgressItem((prev) => (prev ? { ...prev, customPages: pages, pages } : prev))
        }
        onClose={() => setProgressItem(null)}
        onSaved={() => setProgressTick((n) => n + 1)}
        onFinish={() => { setFinishItem(progressItem); setProgressItem(null) }}
        onDnf={() => { setDnfItem(progressItem); setProgressItem(null) }}
      />
      <DnfModal
        isOpen={!!dnfItem}
        item={dnfItem}
        onClose={() => setDnfItem(null)}
        onDone={() => {
          setDnfItem(null)
          load()
        }}
      />
      <FinishModal
        isOpen={!!finishItem}
        item={finishItem}
        onClose={() => setFinishItem(null)}
        onFinished={() => {
          setFinishItem(null)
          load()
        }}
      />
      <FeedSettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </Layout>
  )
}


type Translate = (key: string, vars?: Record<string, string | number>) => string

// The feed's top area under the hero: what's in progress, the reading
// challenge, and what people are talking about, side by side.
function InProgressSection({
  items,
  allItems,
  userId,
  readingChallenge,
  trending,
  visibleBlocks,
  onFinish,
  onEditProgress,
  progressTick,
  onStatusChanged,
  t,
}: {
  items: MediaItem[]
  allItems: MediaItem[]
  userId?: number
  readingChallenge: Challenge | null
  trending: CatalogItem[]
  visibleBlocks: Record<FeedBlock, boolean>
  onFinish: (it: MediaItem) => void
  onEditProgress: (it: MediaItem) => void
  progressTick: number
  onStatusChanged: (id: string, status: ShelfStatus) => void
  t: Translate
}) {
  const VISIBLE_COUNT = 3
  const [showAll, setShowAll] = useState(false)
  const visibleItems = showAll ? items : items.slice(0, VISIBLE_COUNT)

  const goal = readingChallenge && readingChallenge.joined && (readingChallenge.target ?? 0) > 0 ? readingChallenge : null
  const goalPct = goal ? Math.min(100, Math.round(((goal.progress ?? 0) / (goal.target ?? 1)) * 100)) : 0

  return (
    <>
    {/* Phone: the things in progress as one slim swipe row (tap a chip to log
        progress; the editor links to the book's page) and the yearly goal as a single line, so friends' activity
        starts within the first screen. */}
    {((visibleBlocks.progress && items.length > 0) || (visibleBlocks.challenge && goal)) && (
      <div className="mb-5 flex flex-col gap-2.5 lg:hidden">
        {visibleBlocks.progress && items.length > 0 && (
          <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 after:w-1 after:flex-shrink-0 after:content-['']">
            {items.map((it) => (
              <MobileProgressChip key={it.id} item={it} refreshKey={progressTick} onEditProgress={() => onEditProgress(it)} />
            ))}
          </div>
        )}
        {visibleBlocks.challenge && goal && (
          <Link to={`/challenge/${goal.uuid}`} className="flex items-center gap-3 rounded-2xl bg-[var(--surface)] px-3 py-2.5">
            <IoBookOutline className="h-4 w-4 flex-shrink-0 text-nonsprimary" />
            <span className="flex-shrink-0 text-[13px] font-semibold text-[var(--text)]">{t('readingGoalTitle', { year: challengeYear(goal) })}</span>
            <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface-active)]">
              <span className="block h-full rounded-full bg-nonsprimary" style={{ width: `${goalPct}%` }} />
            </span>
            <span className="flex-shrink-0 text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              {goal.progress ?? 0}/{goal.target}
            </span>
          </Link>
        )}
      </div>
    )}

    <section className="hidden lg:flex lg:flex-col lg:gap-3">
      {visibleBlocks.progress && (
        <div className="rounded-2xl bg-[var(--surface)] p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLOR.active }} />
            {t('shelfActive')}
          </h2>
          {items.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">{t('continueHint')}</p>
          ) : (
            <>
              <div className="flex flex-col divide-y divide-[var(--border-subtle)]">
                {visibleItems.map((it) => (
                  <InProgressCard
                    key={it.id}
                    item={it}
                    onFinish={() => onFinish(it)}
                    onEditProgress={() => onEditProgress(it)}
                    refreshKey={progressTick}
                    onStatusChanged={onStatusChanged}
                    t={t}
                  />
                ))}
              </div>
              {items.length > VISIBLE_COUNT && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="mt-2 text-xs font-medium text-[var(--text-muted)] hover:text-nonsprimary"
                >
                  {showAll ? t('showLess') : t('showAll')}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {visibleBlocks.challenge && (
        <div className="flex flex-col gap-3">
          {visibleBlocks.challenge && <ChallengeBlock challenge={readingChallenge} t={t} />}
        </div>
      )}

      <BecauseYouLikedRail library={allItems} userId={userId} />

      {visibleBlocks.trending && trending.length > 0 && <TalkedAboutBlock items={trending} t={t} />}
    </section>
    </>
  )
}

// A handful of book-jacket-ish gradients — picked deterministically by year
// (not truly random) so a given year's challenge always wears the same
// "cover" instead of reshuffling on every render.
const COVER_PALETTE: [string, string][] = [
  ['#6768ab', '#4e4f86'], // nonsprimary (default)
  ['#e0704f', '#a84a2f'], // terracotta
  ['#3f9d7c', '#276a51'], // forest
  ['#4a7fc9', '#2c548f'], // ocean
  ['#c9a13f', '#8f6f22'], // ochre
  ['#b25fa8', '#7a3f73'], // plum
]

function coverColors(year: number): [string, string] {
  const idx = ((year % COVER_PALETTE.length) + COVER_PALETTE.length) % COVER_PALETTE.length
  return COVER_PALETTE[idx]
}

// Reading challenge, as its own fluid-width block (not the fixed-width rail
// card it used to share a row with) — a bigger card fronted by a "book cover"
// panel (its own gradient, book icon, and the year stamped on it like jacket
// art) instead of a plain icon tile.
function ChallengeBlock({ challenge, t }: { challenge: Challenge | null; t: Translate }) {
  if (!challenge) {
    return (
      <div className="flex items-center gap-4 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex aspect-[2/3] w-14 flex-shrink-0 items-center justify-center rounded-lg bg-[var(--primary-soft)]">
          <IoBookOutline className="h-6 w-6 text-nonsprimary" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[var(--text)]">{t('readingChallenge')}</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t('noReadingChallenge')}</p>
        </div>
      </div>
    )
  }

  const target = challenge.target ?? 0
  const progress = challenge.progress ?? 0
  const hasGoal = challenge.joined && target > 0
  const pct = target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0
  const done = (challenge.completed_at ?? 0) > 0
  const year = challengeYear(challenge)
  const title = t('readingGoalTitle', { year })
  const [coverFrom, coverTo] = coverColors(year)

  return (
    <Link
      to={`/challenge/${challenge.uuid}`}
      className={`group block rounded-2xl border p-4 transition-colors hover:border-nonsprimary ${
        hasGoal ? 'border-transparent bg-[var(--surface)]' : 'border-dashed border-[var(--border)]'
      }`}
    >
      <div className="flex items-center gap-4">
        <div
          className="relative flex aspect-[2/3] w-14 flex-shrink-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-lg text-white shadow-sm"
          style={{ backgroundImage: `linear-gradient(to bottom right, ${coverFrom}, ${coverTo})` }}
        >
          <IoBookOutline className="h-5 w-5 opacity-80" />
          <span className="text-xl font-black leading-none">{year}</span>
          <span className="px-1 text-center text-[7px] font-semibold uppercase leading-tight tracking-wider opacity-80">
            {t('readingChallenge')}
          </span>
          {hasGoal && done && (
            <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-nonsprimary text-white ring-2 ring-[var(--surface)]">
              <IoCheckmark className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-nonsprimary">{t('readingChallenge')}</span>
          <h3 className="truncate text-base font-bold text-[var(--text)]">{title}</h3>
          {!hasGoal && <p className="mt-0.5 truncate text-sm text-[var(--text-muted)]">{t('joinReadingChallenge')}</p>}
          {hasGoal && (
            <div className="mt-2">
              <div className="flex items-center justify-between text-sm text-[var(--text-muted)]">
                <span>{t('readingGoalProgress', { progress, target })}</span>
                {pct > 0 && <span className="font-semibold text-nonsprimary">{pct}%</span>}
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-active)]">
                <div className="h-full rounded-full bg-nonsprimary transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
        </div>
        {!hasGoal && (
          <IoArrowForward className="h-5 w-5 flex-shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-nonsprimary" />
        )}
      </div>
    </Link>
  )
}

// Catalog-wide trending picks — one featured (bigger) poster beside the rest
// as a 2x2 grid. Something to browse even on a quiet day for friends'
// activity, and independent of the viewer's own library/friends.
function TalkedAboutBlock({ items, t }: { items: CatalogItem[]; t: Translate }) {
  const [featured, ...rest] = items
  return (
    <div className="rounded-2xl bg-[var(--surface)] p-4">
      <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">{t('talkedAbout')}</h2>
      <div className="flex items-stretch gap-2.5">
        <Link to={mediaPath(featured)} className="group flex w-1/2 flex-shrink-0 flex-col">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-md bg-[var(--container-2)]">
            <BookCover
              url={featured.coverUrl}
              title={featured.title}
              author={featured.author}
              className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
            />
          </div>
          <p className="mt-1 truncate text-xs font-medium text-[var(--text)] group-hover:text-nonsprimary">{featured.title}</p>
        </Link>

        <div className="grid w-1/2 grid-cols-2 gap-2">
          {rest.map((it) => (
            <Link key={it.id} to={mediaPath(it)} className="group min-w-0">
              <div className="relative aspect-[2/3] w-full overflow-hidden rounded-md bg-[var(--container-2)]">
                <BookCover url={it.coverUrl} title={it.title} author={it.author} className="h-full w-full object-cover transition-transform group-hover:scale-105" />
              </div>
              <p className="mt-1 truncate text-[11px] font-medium text-[var(--text)] group-hover:text-nonsprimary">{it.title}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}

/** How far through an in-progress item the viewer is, 0-100 (0 when unknown). */
function useItemProgress(item: MediaItem, refreshKey = 0): number {
  const [latestPage, setLatestPage] = useState<number>(0)
  const [episodeStats, setEpisodeStats] = useState<{ watched: number; total: number } | null>(null)
  useEffect(() => {
    if (item.type === 'book') {
      libraryService.getProgress(item.id).then((rows) => setLatestPage(rows[0]?.page ?? 0)).catch(() => {})
    } else if (item.type === 'series') {
      libraryService.getEpisodeStats(item.id).then(setEpisodeStats).catch(() => {})
    }
  }, [item.id, item.type, refreshKey])

  const totalPages = item.pages ?? 0
  return item.type === 'book' && totalPages > 0 && latestPage > 0
    ? Math.min(100, Math.round((latestPage / totalPages) * 100))
    : item.type === 'series' && episodeStats && episodeStats.total > 0
      ? Math.min(100, Math.round((episodeStats.watched / episodeStats.total) * 100))
      : 0
}

// Phone: one in-progress item as a small chip. The whole chip is one big tap
// target that opens the progress editor (whose header links to the book's page) —
// a separate link on the small cover/title would be too fiddly to hit.
function MobileProgressChip({ item, refreshKey, onEditProgress }: { item: MediaItem; refreshKey: number; onEditProgress: () => void }) {
  const pct = useItemProgress(item, refreshKey)
  return (
    <button
      type="button"
      onClick={onEditProgress}
      className="flex w-[210px] flex-shrink-0 snap-start items-center gap-2.5 rounded-2xl bg-[var(--surface)] p-2 text-left transition-colors active:bg-[var(--surface-hover)]"
    >
      <span className="relative block aspect-[2/3] w-9 flex-shrink-0 overflow-hidden rounded-md bg-[var(--container-2)]">
        <BookCover url={item.coverUrl} title={item.title} author={item.author} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold leading-tight text-[var(--text)]">{item.title}</span>
        <span className="mt-1.5 flex items-center gap-2">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-active)]">
            <span className="block h-full rounded-full bg-nonsprimary" style={{ width: `${pct}%` }} />
          </span>
          <span className="flex-shrink-0 text-[11px] font-semibold tabular-nums text-nonsprimary">{pct}%</span>
        </span>
      </span>
    </button>
  )
}

function InProgressCard({
  item,
  onFinish,
  onEditProgress,
  refreshKey,
  onStatusChanged,
  t,
}: {
  item: MediaItem
  onFinish: () => void
  onEditProgress: () => void
  refreshKey: number
  onStatusChanged: (id: string, status: ShelfStatus) => void
  t: Translate
}) {
  const pct = useItemProgress(item, refreshKey)

  const handleStatusChange = (key: ShelfStatus) => {
    if (key === 'done') { onFinish(); return }
    // Reflect the change immediately (e.g. → "did not finish" drops it out of the
    // in-progress row), then persist.
    onStatusChanged(item.id, key)
    libraryService.updateItem(item.id, { status: key }).catch(() => {})
  }

  return (
    <div className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
      <Link to={mediaPath(item)} className="relative aspect-[2/3] w-12 flex-shrink-0">
        <BookCover url={item.coverUrl} title={item.title} author={item.author} alt={item.title} className="h-full w-full rounded-md object-cover" />
        <TypeBadge type={item.type} position="top-1 right-1" size="h-6 w-6" iconSize="h-3 w-3" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link to={mediaPath(item)}>
          <h3 className="truncate text-sm font-semibold text-[var(--text)]">{item.title}</h3>
          <p className="truncate text-xs text-[var(--text-muted)]">
            {item.author}
            {pct > 0 && <span className="ml-1 font-semibold text-nonsprimary">{pct}%</span>}
          </p>
        </Link>
        {pct > 0 && (
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-active)]">
            <div className="h-full rounded-full bg-nonsprimary transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}

        <div className="mt-1.5">
          <ShelfStatusBar
            item={item}
            currentStatus="active"
            onStatusChange={handleStatusChange}
            onEditProgress={onEditProgress}
          />
        </div>
      </div>
    </div>
  )
}

