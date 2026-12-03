'use client'

import { useState, useEffect, useCallback, useMemo, Fragment, type ReactNode, useRef } from 'react'
import { useParams, useNavigate, useSearchParams, Link } from '@/lib/router'
import Layout from '../components/layout/Layout'
import { DetailPageSkeleton } from '@/components/ui/Skeletons'
import ConnectionsPanel from '@/components/connections/ConnectionsPanel'
import RecommendationsPanel from '@/components/media/RecommendationsPanel'
import type { MediaRecommendations } from '@/services/recommendationService'
import MediaModal from '@/components/media/MediaModal'
import ProgressModal from '@/components/reading/ProgressModal'
import FinishModal from '@/components/reading/FinishModal'
import DnfModal from '@/components/reading/DnfModal'
import ShelfStatusBar from '@/components/media/ShelfStatusBar'
import ReadingDates from '@/components/reading/ReadingDates'
import ReadingProgress from '@/components/reading/ReadingProgress'
import ReadsList from '@/components/reading/ReadsList'
import AwardsSection from '@/components/awards/AwardsSection'
import MediaHistory from '@/components/media/MediaHistory'
import StarsSelector from '../StarsSelector'
import ReviewEditor from '../components/review/ReviewEditor'
import CommentMenu from '../components/feed/CommentMenu'
import ReviewContent from '../components/review/ReviewContent'
import LikeButton from '@/components/feed/LikeButton'
import CommentThread from '@/components/feed/CommentThread'
import { getReviewCommentCounts } from '../services/commentService'
import { libraryService } from '../services/libraryService'
import { tagService } from '../services/tagService'
import { librarianService } from '../services/librarianService'
import { suggestionService } from '../services/suggestionService'
import { getReviews, getFriendShelfStatuses, type ReviewsPage, type CommunityReview, type FriendShelfStatus } from '../services/reviewService'
import ShareModal from '@/components/feed/ShareModal'
import { getFriendUsers } from '../services/activityService'
import { userPath } from '../lib/paths'
import { authedFetch } from '../lib/api'
import { useLoginModal } from '../contexts/LoginModalContext'
import type { MediaItem, ShelfStatus, AppliedTag } from '../types'
import type { CreditPerson, MediaCredits, Edition } from '../lib/mediaMap'
import {
  IoFilmOutline,
  IoBookOutline,
  IoTvOutline,
  IoTimeOutline,
  IoHeart,
  IoHeartOutline,
  IoShareOutline,
  IoArrowBack,
  IoCheckmarkCircle,
  IoCheckmarkCircleOutline,
  IoBookmark,
  IoBookmarkOutline,
  IoCreateOutline,
  IoPencilOutline,
  IoLockClosedOutline,
  IoChevronDown,
  IoChevronBack,
  IoChevronForward,
  IoCalendarOutline,
  IoBookmarksOutline,
  IoChatbubbleOutline,
  IoLogInOutline,
  IoRefreshOutline,
} from 'react-icons/io5'
import { useLanguage } from '../contexts/LanguageContext'
import { usePreferences } from '../contexts/PreferencesContext'
import { FiClipboard } from 'react-icons/fi'
import { useAuth } from '../contexts/AuthContext'
import { isLibrarian } from '../services/librarianService'
import { statusLabel, STATUS_COLOR } from '../lib/shelf'
import TypeBadge from '@/components/badges/TypeBadge'
import BoringAvatar from '@/components/ui/BoringAvatar'
import LanguagePicker from '@/components/ui/LanguagePicker'
import BookCover from '@/components/media/BookCover'

// Intl.DisplayNames instance for resolving ISO 639-1 codes to English language
// names ("ru" → "Russian", "bg" → "Bulgarian"). Created once at module level.
const _langNames = typeof Intl !== 'undefined'
  ? new Intl.DisplayNames(['en'], { type: 'language' })
  : null
const langLabel = (code: string) => _langNames?.of(code) ?? code.toUpperCase()

type CommSort = 'newest' | 'oldest' | 'high' | 'low'

// Compact "Mon YYYY" label for a review's date (unix seconds).
function reviewDate(unixSeconds: number): string {
  if (!unixSeconds) return ''
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
}
const COMM_PER_PAGE = 10
const EDITIONS_PER_PAGE = 12

// CreditPerson, MediaCredits and Edition come from ../lib/mediaMap so the
// server-rendered /b and /m pages can share them.

// Series episodes from GET /api/media/:id/episodes — grouped by season, with the
// current user's watched flags keyed by episode id.
interface Episode {
  id: number
  season: number
  number: number
  title?: string
  overview?: string
  air_date?: string
  runtime_min?: number
  still_url?: string
}
interface SeasonGroup {
  season: number
  episodes: Episode[]
}
interface EpisodesResponse {
  seasons: SeasonGroup[]
  watched: Record<string, number> // episode_id -> watched_at
  watched_count: number
  total: number
}

interface AltTitle {
  id: number
  country_code: string
  language: string
  title: string
  overview: string
  title_type: string
}

interface MediaOneProps {
  /** SSR mode: public catalog data was fetched on the server (the /b and /m
   *  pages). Skips the authed public fetches and overlays personal signals on
   *  the client. Omitted on the legacy authed /shelf route. */
  ssr?: boolean
  initialItem?: MediaItem | null
  initialCredits?: MediaCredits | null
  initialEditions?: Edition[]
  /** Film/series alt titles fetched on the server, so ?lang= renders localized. */
  initialAltTitles?: AltTitle[]
  /** Language from ?lang= (already validated against the catalog), or ''. */
  initialLang?: string
  /** Book edition matching initialLang, preselected for the server render. */
  initialEditionId?: number
  /** Stored similar titles fetched on the server, so they're links in the HTML. */
  initialRecommendations?: MediaRecommendations | null
}

export default function MediaOnePage({
  ssr = false,
  initialItem = null,
  initialCredits = null,
  initialEditions = [],
  initialAltTitles = [],
  initialLang = '',
  initialEditionId,
  initialRecommendations = null,
}: MediaOneProps = {}) {
  const { t } = useLanguage()
  const { preferredMediaLang } = usePreferences()
  const navigate = useNavigate()
  const { user, isAuthenticated, loading: authLoading } = useAuth()
  const { openLogin } = useLoginModal()
  const { id } = useParams<{ id: string }>()
  const [params, setParams] = useSearchParams()
  const [item, setItem] = useState<MediaItem | null>(initialItem)
  const [loading, setLoading] = useState(!initialItem)
  const [credits, setCredits] = useState<MediaCredits | null>(initialCredits)
  // Community tags (StoryGraph-style: pacing/mood/genre/content warnings/…)
  // that have crossed the applied-tag vote threshold — crowdsourced from
  // users on the "already finished" flow (see FinishModal).
  const [appliedTags, setAppliedTags] = useState<AppliedTag[]>([])
  // Collapsed by default (a 1-2 line teaser of all tags flattened together);
  // expanding switches to the full facet-grouped, underline-colored view.
  const [tagsExpanded, setTagsExpanded] = useState(false)
  const [castExpanded, setCastExpanded] = useState(false)
  const [editions, setEditions] = useState<Edition[]>(initialEditions)
  const [editionsTotal, setEditionsTotal] = useState(initialEditions.length)
  const [editionsLoadingMore, setEditionsLoadingMore] = useState(false)
  // Highest editions page fetched so far — tracked explicitly so "load more"
  // advances reliably (deriving it from editions.length breaks once dedupe
  // leaves a non-page-multiple count).
  const editionsPageRef = useRef(0)
  const [episodes, setEpisodes] = useState<EpisodesResponse | null>(null)
  const [editionId, setEditionId] = useState<number | null>(initialEditionId ?? initialItem?.editionId ?? null)
  // The user's chosen reading edition's own cover/title/pages, carried from their
  // shelf signals. Used to show that printing's cover even when the edition isn't
  // in the carousel page that's been loaded yet.
  const [readingEdition, setReadingEdition] = useState<{ cover?: string; title?: string; pages?: number; language?: string } | null>(null)
  // The reader's own page-count correction for this book (0 = none), carried
  // from shelf signals. Overrides the edition/work pages as the progress total.
  const [customPages, setCustomPages] = useState<number>(0)
  const [isbnFind, setIsbnFind] = useState('')
  // State (not derived) so it survives carousel page changes where the selected
  // edition isn't in the currently loaded slice. Initialized synchronously from
  // initialEditions + URL so the first credits fetch already has the right lang.
  const [selectedLang, setSelectedLang] = useState<string>(() => {
    // Lazy useState initializers run during the server render too, where
    // `window` is undefined — reading it there threw and 500'd the whole /m and
    // /b page for no-JS clients (crawlers), killing their social-card preview.
    // Server-render as '' (no ?e= edition deep-link is ever present for a crawler
    // hit anyway); the client initializer below resolves the real language.
    if (typeof window === 'undefined') return initialLang
    const eUuid = new URLSearchParams(window.location.search).get('e')
    if (eUuid && initialEditions.length) {
      const ed = initialEditions.find((e) => e.uuid === eUuid)
      if (ed?.language) return ed.language
    }
    return initialLang
  })

  const [userRating, setUserRating] = useState<number | null>(initialItem?.rating ?? null)
  const [userReview, setUserReview] = useState(initialItem?.review ?? '')
  const [reviewSaving, setReviewSaving] = useState(false)
  const [reviewSaved, setReviewSaved] = useState(false)
  const [userNote, setUserNote] = useState(initialItem?.note ?? '')
  const [editingNote, setEditingNote] = useState(false)
  const [noteEditText, setNoteEditText] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [episodesOpen, setEpisodesOpen] = useState(false)
  // Editors: "fetch new episodes" from TMDB — progress and the last answer.
  const [fetchingEpisodes, setFetchingEpisodes] = useState(false)
  const [episodesNotice, setEpisodesNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [commPage, setCommPage] = useState(0)
  const [commSort, setCommSort] = useState<CommSort>('newest')
  const [commWithReview, setCommWithReview] = useState(false)
  const [commDetailedOnly, setCommDetailedOnly] = useState(false)
  const [reviewsPage, setReviewsPage] = useState<ReviewsPage>({ items: [], total: 0, average: 0, count: 0, page: 0 })
  const [reviewsLoading, setReviewsLoading] = useState(false)
  // Which review's comment thread is expanded (its id), and per-review comment
  // counts so each row can show its count without mounting every thread.
  const [openReviewComments, setOpenReviewComments] = useState<number | null>(null)
  const [reviewCommentCounts, setReviewCommentCounts] = useState<Record<string, number>>({})
  const [friendReviews, setFriendReviews] = useState<CommunityReview[]>([])
  const [friendStatuses, setFriendStatuses] = useState<FriendShelfStatus[]>([])
  const [friendsLoaded, setFriendsLoaded] = useState(false)
  const commSectionRef = useRef<HTMLDivElement>(null)
  // ?review=<uuid> deep link: the first reviews fetch asks the server for the
  // page holding that review, then it's scrolled to and briefly highlighted.
  // The ref is consumed once so later paging/sorting behaves normally; the param
  // stays in the URL so a reload replays the highlight.
  const anchorRef = useRef<string | null>(params.get('review'))
  const [highlightReview, setHighlightReview] = useState<number | null>(null)
  const jumpTo = (sectionId: string) => {
    // Jumping to the episodes opens the list too — a collapsed one looks empty.
    if (sectionId === 'section-episodes') setEpisodesOpen(true)
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const editionsRef = useRef<HTMLDivElement>(null)
  const scrollEditions = (dir: number) => editionsRef.current?.scrollBy({ left: dir * 340, behavior: 'smooth' })
  const [shareOpen, setShareOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  // Reads/dates/progress/history are collapsed by default on mobile (a lot of
  // vertical space); always shown on desktop regardless of this flag.
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [suggestionToast, setSuggestionToast] = useState('')
  const flashSuggestion = () => {
    setSuggestionToast('Suggestion submitted for librarian review')
    setTimeout(() => setSuggestionToast(''), 3000)
  }
  const [editingReview, setEditingReview] = useState(false)
  const [progressOpen, setProgressOpen] = useState(false)
  const [finishOpen, setFinishOpen] = useState(false)
  const [dnfOpen, setDnfOpen] = useState(false)
  const [altTitles, setAltTitles] = useState<AltTitle[]>(initialAltTitles)
  const [mediaLang, setMediaLang] = useState(initialItem?.type === 'book' ? '' : initialLang)
  // Bumped when the progress modal closes, so the reading-progress log refetches.
  const [progressRefresh, setProgressRefresh] = useState(0)

  const loadItem = useCallback(() => {
    if (!id) return
    libraryService.getItem(id).then((found) => {
      if (found) {
        setItem(found)
        setUserRating(found.rating ?? null)
        setUserReview(found.review ?? '')
        setUserNote(found.note ?? '')
        setEditionId(found.editionId ?? null)
      }
      setLoading(false)
    })
  }, [id])

  // SSR pages (/b, /m) already carry the public catalog data from the server;
  // once we know who's signed in, overlay their personal signals
  // (shelf/like/rating/review). Non-SSR routes (legacy /shelf) fetch everything
  // through the authed API as before.
  useEffect(() => {
    if (!ssr) {
      loadItem()
      return
    }
    if (!isAuthenticated || !initialItem) return
    let cancelled = false
    libraryService.getSignals(initialItem.id).then((sig) => {
      if (cancelled) return
      // Signals carry unix seconds; MediaItem holds ISO strings for dates.
      const toIso = (s?: number) => (s ? new Date(s * 1000).toISOString() : undefined)
      setItem((prev) =>
        prev
          ? { ...prev, ...sig, startedAt: toIso(sig.startedAt), finishedAt: toIso(sig.finishedAt), lastActivityAt: toIso(sig.lastActivityAt) }
          : prev,
      )
      setUserRating(sig.rating ?? null)
      setUserReview(sig.review ?? '')
      setUserNote(sig.note ?? '')
      setEditionId(sig.editionId ?? null)
      setReadingEdition(
        sig.editionId ? { cover: sig.editionCover, title: sig.editionTitle, pages: sig.editionPages, language: sig.editionLanguage } : null,
      )
      setCustomPages(sig.customPages ?? 0)
      // Seed the byline language from the reading edition so author credits
      // localize to it immediately — the title already does (from the edition
      // title carried here), and this keeps the author in step.
      if (sig.editionId && sig.editionLanguage) setSelectedLang(sig.editionLanguage)
    })
    return () => {
      cancelled = true
    }
  }, [ssr, isAuthenticated, initialItem, loadItem])

  // Cast & crew with stable person uuids, for linking to /p/<uuid>. Re-fetches
  // when the selected edition's language changes so person names are localized
  // to that language (using aliases when available, falling back to canonical).
  useEffect(() => {
    if (!id) return
    let cancelled = false
    const url = selectedLang ? `/api/media/${id}/credits?lang=${selectedLang}` : `/api/media/${id}/credits`
    authedFetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => !cancelled && c && setCredits(c))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [id, selectedLang])

  // Community tags — public read, independent of sign-in state.
  useEffect(() => {
    if (!id) return
    let cancelled = false
    tagService.getAppliedTags(id).then((tags) => { if (!cancelled) setAppliedTags(tags) })
    return () => {
      cancelled = true
    }
  }, [id, finishOpen])

  // Editions (books) for the metadata section, loaded a page at a time. Always
  // refetches the first page on the client — even on SSR pages, where
  // `initialEditions` is only the first paint — so newly imported editions show
  // up without waiting for a fresh server render. More are pulled on demand via
  // the "load more" control.
  useEffect(() => {
    if (!id) return
    let cancelled = false
    authedFetch(`/api/media/${id}/editions?page=0&limit=${EDITIONS_PER_PAGE}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return
        const eds: Edition[] = d.editions ?? []
        setEditions(eds)
        setEditionsTotal(d.total ?? eds.length)
        editionsPageRef.current = 0
        // Update selectedLang when the active edition appears in this batch.
        // Don't clear it when not found — the edition may be on a later page.
        const eUuid = new URLSearchParams(window.location.search).get('e')
        const foundEd = eUuid
          ? eds.find((e) => e.uuid === eUuid)
          : editionId ? eds.find((e) => e.id === editionId) : null
        if (foundEd?.language) setSelectedLang(foundEd.language)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [id])

  // Community ratings & reviews — server-computed (aggregate score + a sorted,
  // filtered, paginated page of reviewers). Refetches when the work changes or
  // the sort/filter/page controls change. Keyed by the numeric catalog id so an
  // unrelated `item` overlay (e.g. the user's own rating) doesn't refetch.
  const mediaNumId = item?.id
  useEffect(() => {
    if (!mediaNumId) return
    let cancelled = false
    setReviewsLoading(true)
    const anchor = anchorRef.current
    getReviews(mediaNumId, { sort: commSort, withReview: commWithReview, detailed: commDetailedOnly, page: commPage, perPage: COMM_PER_PAGE, anchor: anchor ?? undefined })
      .then((p) => {
        if (cancelled) return
        setReviewsPage(p)
        if (!anchor) return
        anchorRef.current = null
        const hit = p.items.find((r) => r.uuid === anchor || String(r.id) === anchor)
        if (hit) setHighlightReview(hit.id)
        // The server returned the anchor's page; adopt it so the pager agrees
        // (the refetch this triggers is the same page, now without the anchor).
        if (p.page !== commPage) setCommPage(p.page)
      })
      .finally(() => { if (!cancelled) setReviewsLoading(false) })
    return () => {
      cancelled = true
    }
  }, [mediaNumId, commSort, commWithReview, commDetailedOnly, commPage])

  // Scroll the deep-linked review into view once it has rendered, hold the
  // highlight for a moment, then let it fade.
  useEffect(() => {
    if (highlightReview == null) return
    const scroll = setTimeout(() => {
      document.getElementById(`review-${highlightReview}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 120)
    const clear = setTimeout(() => setHighlightReview(null), 3200)
    return () => { clearTimeout(scroll); clearTimeout(clear) }
  }, [highlightReview])

  // Batch the comment count for every review on the current page in one call,
  // so each row shows its count without mounting all the threads. An open thread
  // whose review isn't on the current page simply doesn't render, so there's no
  // separate collapse step.
  useEffect(() => {
    const ids = reviewsPage.items.map((r) => r.id).filter((n) => n > 0)
    if (ids.length === 0) return
    let cancelled = false
    getReviewCommentCounts(ids).then((counts) => { if (!cancelled) setReviewCommentCounts(counts) })
    return () => {
      cancelled = true
    }
  }, [reviewsPage])

  // Friends' ratings/reviews AND shelf statuses (want-to-read/reading/etc.)
  // for this media item. Loads once per page visit: fetches the friend list
  // from nons-server, then pulls both facets for this specific catalog item
  // in parallel — a friend who only shelved the item (no rating/review yet)
  // still shows up via the statuses fetch. Only runs when authenticated.
  const userId = user?.id
  useEffect(() => {
    if (!isAuthenticated || !userId || !mediaNumId) return
    let cancelled = false
    const me = { id: userId, name: user?.name || user?.username || '', handle: user?.username || '', uuid: user?.uuid }
    getFriendUsers(me).then((map) => {
      if (cancelled) return
      setFriendsLoaded(true)
      if (map.size === 0) return
      const userIds = [...map.keys()]
      getReviews(mediaNumId, { userIds, perPage: userIds.length + 1 })
        .then((p) => { if (!cancelled) setFriendReviews(p.items.filter((r) => r.userId !== userId)) })
      getFriendShelfStatuses(mediaNumId, userIds)
        .then((items) => { if (!cancelled) setFriendStatuses(items.filter((s) => s.userId !== userId)) })
    })
    return () => { cancelled = true }
  }, [isAuthenticated, userId, mediaNumId])

  // Append the next page of editions to the carousel.
  const loadMoreEditions = useCallback(() => {
    if (!id || editionsLoadingMore) return
    const page = editionsPageRef.current + 1
    setEditionsLoadingMore(true)
    authedFetch(`/api/media/${id}/editions?page=${page}&limit=${EDITIONS_PER_PAGE}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return
        editionsPageRef.current = page
        setEditions((prev) => {
          // Dedupe by id in case pages overlap (e.g. a new edition shifted paging).
          const seen = new Set(prev.map((e) => e.id))
          return [...prev, ...((d.editions ?? []) as Edition[]).filter((e) => !seen.has(e.id))]
        })
        setEditionsTotal(d.total ?? editionsTotal)
      })
      .catch(() => {})
      .finally(() => setEditionsLoadingMore(false))
  }, [id, editionsLoadingMore, editionsTotal])

  // Episodes (series), grouped by season with the user's watched flags. Only
  // fetched once we know the item is a series.
  useEffect(() => {
    if (!id || item?.type !== 'series') return
    let cancelled = false
    authedFetch(`/api/media/${id}/episodes`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && setEpisodes(d))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [id, item?.type])

  // Alternative titles and localized descriptions for movies/series. Fetched
  // once per page; auto-selects the user's preferred language when available.
  useEffect(() => {
    if (!id || item?.type === 'book') return
    let cancelled = false
    // Keep the server-seeded titles/lang (from ?lang=) on first mount so the
    // localized render doesn't flash back to the original title.
    if (!initialAltTitles.length) {
      setAltTitles([])
      setMediaLang(initialLang)
    }
    authedFetch(`/api/media/${id}/alt-titles`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return
        const titles: AltTitle[] = d.titles ?? []
        setAltTitles(titles)
        // An explicit ?lang= in the URL wins over the saved preference. Read it
        // live (not from the prop) so a later "Default" choice isn't undone.
        const urlLang = (new URLSearchParams(window.location.search).get('lang') ?? '')
          .toLowerCase().split(/[-_]/)[0]
        if (urlLang && titles.some((t) => t.language === urlLang)) {
          setMediaLang(urlLang)
        } else if (preferredMediaLang && titles.some((t) => t.language === preferredMediaLang)) {
          setMediaLang(preferredMediaLang)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [id, item?.type, preferredMediaLang])

  // Mark/unmark an episode watched and reflect it in local state immediately.
  const toggleWatched = async (episodeId: number, watched: boolean) => {
    setEpisodes((prev) => {
      if (!prev) return prev
      const next = { ...prev.watched }
      if (watched) next[episodeId] = Math.floor(Date.now() / 1000)
      else delete next[episodeId]
      return { ...prev, watched: next, watched_count: Object.keys(next).length }
    })
    await authedFetch(`/api/episodes/${episodeId}/watch`, { method: watched ? 'PUT' : 'DELETE' })
  }

  // Editors (librarians): ask TMDB for episodes the catalog doesn't have yet.
  const fetchNewEpisodes = async () => {
    if (!item || fetchingEpisodes) return
    setFetchingEpisodes(true)
    setEpisodesNotice(null)
    try {
      const r = await librarianService.refreshEpisodes(item.id)
      if (r.added > 0) {
        const d = await authedFetch(`/api/media/${id}/episodes`).then((x) => (x.ok ? x.json() : null))
        if (d) setEpisodes(d)
      }
      setEpisodesNotice({ ok: true, text: r.added > 0 ? t('episodesAdded', { count: r.added }) : t('noNewEpisodes') })
    } catch (e) {
      setEpisodesNotice({ ok: false, text: (e as Error).message })
    } finally {
      setFetchingEpisodes(false)
      setTimeout(() => setEpisodesNotice(null), 6000)
    }
  }

  // The first episode (season by season) the user hasn't watched — what the
  // "next up" row offers to tick off in one tap.
  const nextEpisode = episodes?.seasons.flatMap((sn) => sn.episodes).find((ep) => !episodes.watched[ep.id])

  // Mutations go by the numeric catalog id — the route param may be the uuid
  // (from /b/<uuid> and /m/<uuid> URLs), which only the read path resolves.
  const patch = async (updates: Partial<MediaItem>) => {
    if (!item) return
    const updated = await libraryService.updateItem(item.id, updates)
    setItem(updated)
  }

  const handleRemove = async () => {
    if (!item) return
    await libraryService.deleteItem(item.id)
    loadItem()
  }

  const handleRatingChange = async (val: number) => {
    setUserRating(val)
    await patch({ rating: val })
  }

  const handleRatingClear = async () => {
    setUserRating(null)
    await patch({ rating: undefined })
  }

  const saveReview = async () => {
    if (!item) return
    setReviewSaving(true)
    setReviewSaved(false)
    try {
      await libraryService.setReview(item.id, userReview)
      setItem((prev) => (prev ? { ...prev, review: userReview } : prev))
      setReviewSaved(true)
    } finally {
      setReviewSaving(false)
    }
  }

  const saveNote = async () => {
    if (!item) return
    setNoteSaving(true)
    try {
      await libraryService.setNote(item.id, noteEditText)
      setUserNote(noteEditText)
      setEditingNote(false)
    } finally {
      setNoteSaving(false)
    }
  }

  // Switch the film/series language and mirror it in the URL (?lang=) so the
  // link being shared/indexed matches what's on screen. History is rewritten in
  // place (no navigation, no server round-trip); Default drops the param.
  const changeMediaLang = (lang: string) => {
    setMediaLang(lang)
    const next = new URLSearchParams(window.location.search)
    if (lang) next.set('lang', lang)
    else next.delete('lang')
    const qs = next.toString()
    window.history.replaceState(window.history.state, '', qs ? `?${qs}` : window.location.pathname)
  }

  // Select an edition: reflect it in the URL (?e=<edition-uuid>) so the choice is
  // shareable, and — when the book is on the user's shelf — persist it as the
  // edition they're reading. Re-clicking the selected one clears it.
  const chooseEdition = async (e: Edition) => {
    if (!item) return
    const selected = (e.uuid && e.uuid === params.get('e')) || editionId === e.id
    const next = new URLSearchParams(params)
    if (selected) {
      next.delete('e')
      next.delete('lang')
      setEditionId(null)
      setReadingEdition(null)
      setSelectedLang('')
      if (item.status) await libraryService.setEdition(item.id, 0)
    } else {
      if (e.uuid) next.set('e', e.uuid)
      if (e.language) next.set('lang', e.language)
      else next.delete('lang')
      setEditionId(e.id)
      setReadingEdition({ cover: e.cover_url, title: e.title, pages: e.pages, language: e.language })
      setSelectedLang(e.language ?? '')
      if (item.status) await libraryService.setEdition(item.id, e.id)
    }
    setParams(next, { replace: true })
  }

  if (loading) {
    return (
      <Layout>
        <DetailPageSkeleton />
      </Layout>
    )
  }
  if (!item) {
    return (
      <Layout>
        <div className="py-24 text-center text-[var(--text-muted)]">{t('itemNotFound')}</div>
      </Layout>
    )
  }

  const isBook = item.type === 'book'
  const isSeries = item.type === 'series'
  const Icon = isBook ? IoBookOutline : isSeries ? IoTvOutline : IoFilmOutline
  const typeLabel = isBook ? t('book') : isSeries ? t('series') : t('film')
  // null when the item isn't on the user's shelf yet, so the control shows
  // "Add to shelf" rather than a pre-selected status.
  const status = item.status ?? null
  const genres = Array.isArray(item.genre) ? item.genre : item.genre ? [item.genre] : []
  const displayRating = userRating !== null ? `${(userRating / 2).toFixed(1)}/5` : t('unrated')

  const totalCommPages = Math.max(1, Math.ceil(reviewsPage.total / COMM_PER_PAGE))
  const commPageItems = reviewsPage.items

  const goCommPage = (p: number) => {
    setCommPage(p)
    requestAnimationFrame(() => {
      const el = commSectionRef.current
      if (!el) return
      const top = el.getBoundingClientRect().top + window.scrollY - 88
      window.scrollTo({ top, behavior: 'smooth' })
    })
  }

  // A person rendered as a chip linking to their /p/<uuid> page.
  const personChip = (p: CreditPerson, sub?: string) => (
    <Link
      key={p.uuid}
      to={`/p/${p.uuid}`}
      className="flex items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] py-1 pl-1 pr-3 text-xs text-[var(--text)] transition-colors hover:border-nonsprimary hover:bg-[var(--primary-soft)]"
    >
      {p.photo_url ? (
        <img src={p.photo_url} alt="" loading="lazy" className="h-5 w-5 flex-shrink-0 rounded-full object-cover" />
      ) : (
        <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[9px] font-semibold text-nonsprimary">
          {p.name.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="flex flex-col leading-tight">
        <span>{p.name}</span>
        {sub ? <span className="text-[var(--text-muted)]">{sub}</span> : null}
      </span>
    </Link>
  )

  const crewSection = (label: string, entries?: { person: CreditPerson }[]) =>
    entries && entries.length > 0 ? (
      <div>
        <h3 className="mb-2.5 text-[10px] uppercase tracking-widest text-[var(--text-muted)]">{label}</h3>
        <div className="flex flex-wrap gap-2">{entries.map((e) => personChip(e.person))}</div>
      </div>
    ) : null

  // Byline makers: authors for books, directors for movies — linked when we have
  // credits, otherwise the plain denormalized name.
  const makers = isBook ? credits?.authors : credits?.directors

  // Byline text localized to the selected edition's language (credits are
  // refetched per selectedLang, so makers' names already reflect it). Falls back
  // to the work's denormalized author/director when no credits are loaded.
  const displayAuthor =
    makers && makers.length > 0
      ? makers.map((m) => m.person.name).join(', ')
      : isBook ? item.author : item.director || item.author
  // Whether the byline row has anything to show at all — hidden entirely
  // (rather than showing a bare "Written by"/"Directed by" label) when
  // neither credits nor the denormalized author/director are known.
  const hasByline = Boolean(displayAuthor)

  // The edition currently in focus: from the ?e=<uuid> URL param, falling back to
  // the user's shelf reading-edition, then the librarian-picked primary edition.
  // Its cover/details take over the page.
  const selectedEdition =
    editions.find((e) => e.uuid && e.uuid === params.get('e')) ??
    editions.find((e) => e.id === editionId) ??
    editions.find((e) => e.is_primary) ??
    null
  // Cover priority: the in-focus edition (when loaded), then the user's reading
  // edition's own cover (carried from signals, so it shows even before that
  // edition's carousel page loads), then the work's cover.
  const coverUrl = selectedEdition?.cover_url || readingEdition?.cover || item.coverUrl

  // For movies/series: the alt title entry matching the selected language, if any.
  // Prefer entries that carry an overview (from translations) over title-only ones.
  const altTitleEntry = useMemo(() => {
    if (isBook || !mediaLang) return null
    const matches = altTitles.filter((t) => t.language === mediaLang && t.title)
    return matches.find((t) => t.overview) ?? matches[0] ?? null
  }, [isBook, mediaLang, altTitles])

  // Available language chips: one per distinct language code that has at least one
  // title entry, sorted alphabetically by display name.
  const altLangs = useMemo(() => {
    const seen = new Set<string>()
    const langs: { code: string; label: string }[] = []
    for (const t of altTitles) {
      if (!t.language || seen.has(t.language)) continue
      seen.add(t.language)
      langs.push({ code: t.language, label: langLabel(t.language) })
    }
    return langs.sort((a, b) => a.label.localeCompare(b.label))
  }, [altTitles])

  // Title priority mirrors the cover: the in-focus edition's own title (e.g. a
  // translated printing in another language), then the user's reading edition's
  // title, then the work's. So switching editions retitles the page.
  const displayTitle = altTitleEntry?.title || selectedEdition?.title || readingEdition?.title || item.title
  // Page count to measure reading progress against: the reader's own correction
  // first (their copy doesn't match the catalog), then the selected edition's
  // (the printing you're actually reading), then the work's.
  const totalPages = customPages || selectedEdition?.pages || readingEdition?.pages || item.pages || 0

  // Interactive controls (shelf, rating, review, favorite, edit) are for signed-in
  // users. Anonymous visitors and crawlers still get the full public content; we
  // show them a sign-in call-to-action instead. While the session check is in
  // flight (and during SSR) we show neither, so the server HTML stays clean.
  const canInteract = isAuthenticated
  const showSignIn = !authLoading && !isAuthenticated
  const signInPrompt = (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
      <p className="text-sm font-semibold text-[var(--text)]">{t('signInToShelfTitle')}</p>
      <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">{t('signInToShelfText')}</p>
      <button
        onClick={() => openLogin('shelf')}
        className="mt-3 w-full rounded-xl bg-nonsprimary py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
      >
        {t('login')}
      </button>
    </div>
  )

  // Aggregate rating shown in the header (both mobile + desktop) — the big
  // score number beside the full 5-star row and the rating count, matching
  // the community-rating block further down the page. Reuses the same
  // reviewsPage aggregate that section shows in full.
  const communityRating =
    reviewsPage.count > 0 ? (
      <div className="flex items-center gap-2.5">
        <span className="text-2xl font-bold leading-none text-[var(--text)]">{(reviewsPage.average / 2).toFixed(1)}</span>
        <div className="flex flex-col gap-0.5">
          <StarsSelector initialValue={reviewsPage.average} isEditable={false} size="sm" />
          <span className="pl-1 text-[11px] leading-none text-[var(--text-muted)]">{t('ratingsCountLabel', { n: reviewsPage.count.toLocaleString() })}</span>
        </div>
      </div>
    ) : (
      <span className="text-xs text-[var(--text-muted)]">{t('noRatingsReviews')}</span>
    )

  return (
    <Layout>
      {/* Desktop back button (mobile has its back button inside the hero band) */}
      <button
        onClick={() => navigate(-1)}
        className="mb-6 hidden items-center gap-2 text-sm text-[var(--text-muted)] transition-colors hover:text-[var(--text)] md:inline-flex"
      >
        <IoArrowBack className="h-4 w-4" />
        {t('back')}
      </button>

      {/* ── Mobile-only Book-profile hero + curved sheet ── */}
      <div className="mb-6 md:hidden">
        <section className="relative -mx-4 -mt-6 bg-[color-mix(in_srgb,var(--container)_82%,var(--color-nonsprimary)_18%)] px-4 pb-11 pt-4">
          {coverUrl && (
            <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={coverUrl}
                src={coverUrl}
                alt=""
                onError={(e) => { e.currentTarget.style.display = 'none' }}
                className="h-full w-full scale-125 object-cover opacity-25 blur-2xl saturate-125"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[var(--bg)]/35 via-[var(--bg)]/45 to-[var(--bg)]/70" />
            </div>
          )}

          <div className="relative">
            <div className="relative z-20 mb-4 flex items-center justify-between gap-3">
              <button
                onClick={() => navigate(-1)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg)]/35 px-3 py-1.5 text-xs font-medium text-[var(--text)] backdrop-blur-sm transition-colors hover:bg-[var(--bg)]/55"
              >
                <IoArrowBack className="h-3.5 w-3.5" />
                {t('back')}
              </button>

              {!isBook && altLangs.length > 0 && (
                <LanguagePicker
                  variant="inline"
                  size="sm"
                  align="right"
                  value={mediaLang}
                  onChange={changeMediaLang}
                  options={altLangs.map((l) => l.code)}
                  emptyLabel="Default"
                />
              )}
            </div>

            <div className="flex items-center gap-5">
              <div className="relative aspect-[2/3] w-[116px] flex-shrink-0 overflow-hidden rounded-xl bg-[var(--container-2)] shadow-2xl ring-1 ring-white/15 sm:w-[136px]">
                <BookCover url={coverUrl} title={displayTitle} author={item.author} alt={displayTitle} loading="eager" />
                <TypeBadge type={item.type} position="top-2 right-2" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="mb-2">{communityRating}</div>

                <h1 className="text-2xl font-bold leading-tight tracking-tight text-[var(--text)]">
                  {displayTitle}
                </h1>

                {hasByline && (
                  <p className="mt-1.5 text-sm text-[var(--text)]/80">
                    {isBook ? t('by') : t('directedBy')}{' '}
                    {makers && makers.length > 0 ? (
                      makers.map((m, i) => (
                        <span key={m.person.uuid}>
                          {i > 0 ? ', ' : ''}
                          <Link to={`/p/${m.person.uuid}`} className="font-medium text-[var(--text)] hover:text-nonsprimary hover:underline">
                            {m.person.name}
                          </Link>
                        </span>
                      ))
                    ) : item.makerUuid ? (
                      <Link to={`/p/${item.makerUuid}`} className="font-medium text-[var(--text)] hover:text-nonsprimary hover:underline">
                        {isBook ? item.author : item.director || item.author}
                      </Link>
                    ) : (
                      <span className="font-medium text-[var(--text)]">{isBook ? item.author : item.director || item.author}</span>
                    )}
                  </p>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <Icon className="h-3.5 w-3.5" />
                    {typeLabel}
                  </span>
                  {item.year && (
                    <>
                      <span className="text-[var(--border-strong)]">·</span>
                      <span>{item.year}</span>
                    </>
                  )}
                  {isBook && item.pages ? (
                    <>
                      <span className="text-[var(--border-strong)]">·</span>
                      <span>{t('pagesCount', { count: item.pages })}</span>
                    </>
                  ) : !isBook && item.duration ? (
                    <>
                      <span className="text-[var(--border-strong)]">·</span>
                      <span>{item.duration}</span>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Curved sheet rising over the mobile hero */}
        <div className="relative z-10 -mx-4 -mt-6 rounded-t-[28px] bg-[var(--bg)] px-4 pt-5">
          <div className="mx-auto flex max-w-md items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {canInteract ? (
                <>
                  <button
                    onClick={() => patch({ favorite: !item.favorite })}
                    title={item.favorite ? t('saved') : t('save')}
                    aria-label={item.favorite ? t('saved') : t('save')}
                    className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                      item.favorite
                        ? 'bg-nonsprimary text-white'
                        : 'text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]'
                    }`}
                  >
                    {item.favorite ? <IoHeart className="h-[19px] w-[19px]" /> : <IoHeartOutline className="h-[19px] w-[19px]" />}
                  </button>
                  {status !== null && (
                    <button
                      onClick={() => {
                        setNoteEditText(userNote)
                        setEditingNote(true)
                        document.getElementById('private-note-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      }}
                      title={t('privateNote') || 'Private note'}
                      aria-label={t('privateNote') || 'Private note'}
                      className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <FiClipboard className="h-[18px] w-[18px]" />
                    </button>
                  )}
                </>
              ) : (
                <div className="h-10 w-10" />
              )}
            </div>

            <div className="flex flex-1 justify-center">
              {canInteract ? (
                <ShelfStatusBar
                  item={item}
                  currentStatus={status}
                  onStatusChange={(s) => {
                    if (s === 'done') { setFinishOpen(true); return }
                    if (s === 'dnf') { setDnfOpen(true); return }
                    patch({ status: s })
                  }}
                  onEditProgress={status === 'active' ? () => setProgressOpen(true) : undefined}
                  onRemove={handleRemove}
                  variant="button"
                />
              ) : showSignIn ? (
                <button
                  onClick={() => openLogin('shelf')}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-nonsprimary px-5 text-sm font-semibold text-white transition-colors hover:bg-nonsprimaryfocus"
                >
                  <IoLogInOutline className="h-4 w-4" />
                  {t('signInToAdd')}
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShareOpen(true)}
                title={t('share')}
                aria-label={t('share')}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
              >
                <IoShareOutline className="h-[19px] w-[19px]" />
              </button>
              {canInteract && (
                <button
                  onClick={() => setEditing(true)}
                  title={isLibrarian(user?.role) ? t('edit') : 'Suggest an edit'}
                  aria-label={isLibrarian(user?.role) ? t('edit') : 'Suggest an edit'}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                >
                  <IoCreateOutline className="h-[19px] w-[19px]" />
                </button>
              )}
            </div>
          </div>

          {/* Small mobile table of contents */}
          <nav aria-label="Contents" className="mx-auto mt-4 flex flex-wrap items-center justify-center gap-1.5">
            {[
              { id: 'section-about', label: t('about') || 'About', show: true },
              { id: 'section-cast', label: t('cast'), show: Boolean((credits && credits.cast.length > 0) || (!credits && !isBook && item.actors && item.actors.length > 0)) },
              { id: 'section-episodes', label: t('episodes'), show: Boolean(isSeries && episodes && episodes.total > 0) },
              { id: 'section-editions', label: t('editions') || 'Editions', show: Boolean(isBook && editions.length > 0) },
              {
                id: 'section-reviews',
                label: reviewsPage.count > 0 ? `${t('ratingsReviewsTitle') || 'Reviews'} · ${reviewsPage.count}` : (t('ratingsReviewsTitle') || 'Reviews'),
                show: true,
              },
            ]
              .filter((entry) => entry.show)
              .map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => jumpTo(entry.id)}
                  className="rounded-full bg-[var(--surface)] px-3 py-1 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                >
                  {entry.label}
                </button>
              ))}
          </nav>
        </div>
      </div>

      {/* ── Classic two-column desktop layout + mobile body below ── */}
      <div className="flex flex-col gap-8 md:flex-row md:gap-10">
        {/* ── Left: desktop sticky cover + shelf + actions + history ── */}
        <div className="flex w-full flex-shrink-0 flex-col gap-3 md:sticky md:top-[88px] md:w-64 md:self-start">
          <div className="relative hidden aspect-[2/3] overflow-hidden rounded-2xl bg-[var(--container-2)] shadow-2xl ring-1 ring-white/10 md:block">
            <BookCover url={coverUrl} title={displayTitle} author={item.author} alt={displayTitle} loading="eager" />
            <TypeBadge type={item.type} position="top-2.5 right-2.5" />
          </div>

          {canInteract ? (
            <div className="flex flex-col gap-2.5">
              <div className="hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] p-3 md:block">
                <ShelfStatusBar
                  item={item}
                  currentStatus={status}
                  onStatusChange={(s) => {
                    if (s === 'done') { setFinishOpen(true); return }
                    if (s === 'dnf') { setDnfOpen(true); return }
                    patch({ status: s })
                  }}
                  onEditProgress={status === 'active' ? () => setProgressOpen(true) : undefined}
                  onRemove={handleRemove}
                />
              </div>

              <div className="hidden gap-2 md:flex">
                <button
                  onClick={() => patch({ favorite: !item.favorite })}
                  className={`flex h-9 flex-1 items-center justify-center gap-2 rounded-xl text-xs font-medium transition-all ${
                    item.favorite
                      ? 'bg-nonsprimary text-white'
                      : 'bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
                  }`}
                >
                  {item.favorite ? <IoHeart className="h-4 w-4" /> : <IoHeartOutline className="h-4 w-4" />}
                  {item.favorite ? t('saved') : t('save')}
                </button>
                <button
                  onClick={() => setShareOpen(true)}
                  title={t('share')}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                >
                  <IoShareOutline className="h-4 w-4" />
                </button>
                {status !== null && (
                  <button
                    onClick={() => { setNoteEditText(userNote); setEditingNote(true); document.getElementById('private-note-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}
                    title={t('privateNote') || 'Private note'}
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-nonsprimary"
                  >
                    <FiClipboard className="h-4 w-4" />
                  </button>
                )}
                <button
                  onClick={() => setEditing(true)}
                  title={isLibrarian(user?.role) ? t('edit') : 'Suggest an edit'}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-nonsprimary"
                >
                  <IoCreateOutline className="h-4 w-4" />
                </button>
              </div>

              {status !== null && (
                <>
                  <button
                    type="button"
                    onClick={() => setDetailsOpen((v) => !v)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2.5 text-xs font-medium text-[var(--text-muted)] md:hidden"
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex items-center gap-1"><IoCalendarOutline className="h-3.5 w-3.5" />{t('exportGroupDates')}</span>
                      <span className="flex items-center gap-1"><IoBookmarksOutline className="h-3.5 w-3.5" />{isBook ? t('yourReads') : t('yourWatches')}</span>
                      <span className="flex items-center gap-1"><IoTimeOutline className="h-3.5 w-3.5" />{t('historyTitle')}</span>
                    </span>
                    <IoChevronDown className={`h-4 w-4 flex-shrink-0 transition-transform duration-200 ${detailsOpen ? 'rotate-180' : ''}`} />
                  </button>
                  <div className={`flex-col gap-3 ${detailsOpen ? 'flex' : 'hidden'} md:flex`}>
                    <ReadsList item={item} refreshKey={progressRefresh} />
                    <ReadingDates key={`${item.startedAt ?? ''}|${item.finishedAt ?? ''}`} item={item} onSaved={loadItem} />
                    {status !== 'done' && isBook && <ReadingProgress item={item} total={totalPages} refreshKey={progressRefresh} />}
                    <MediaHistory item={item} refreshKey={progressRefresh} />
                  </div>
                </>
              )}
            </div>
          ) : showSignIn ? (
            <div className="hidden md:block">{signInPrompt}</div>
          ) : null}
        </div>

        {/* ── Right: desktop title + synopsis + details + reviews ── */}
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <div className="hidden md:block">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs uppercase tracking-widest text-[var(--text-muted)]">
              <Icon className="h-3.5 w-3.5" />
              <span>{typeLabel}</span>
              {item.year && (
                <>
                  <span className="text-[var(--border-strong)]">·</span>
                  <span>{item.year}</span>
                </>
              )}
              {!isBook && item.duration && (
                <>
                  <span className="text-[var(--border-strong)]">·</span>
                  <IoTimeOutline className="h-3.5 w-3.5" />
                  <span>{item.duration}</span>
                </>
              )}
              {isBook && item.pages ? (
                <>
                  <span className="text-[var(--border-strong)]">·</span>
                  <span>{t('pagesCount', { count: item.pages })}</span>
                </>
              ) : null}
              {!isBook && altLangs.length > 0 && (
                <>
                  <span className="text-[var(--border-strong)]">·</span>
                  <LanguagePicker
                    variant="inline"
                    size="md"
                    value={mediaLang}
                    onChange={changeMediaLang}
                    options={altLangs.map((l) => l.code)}
                    emptyLabel="Default"
                  />
                </>
              )}
            </div>

            <div className="mb-2">
              <h1 className="text-3xl font-bold leading-tight tracking-tight text-[var(--text)] md:text-[2.6rem]">
                {displayTitle}
              </h1>
            </div>

            {hasByline && (
              <p className="text-sm text-[var(--text-muted)]">
                {isBook ? t('writtenBy') : t('directedBy')}{' '}
                {makers && makers.length > 0 ? (
                  makers.map((m, i) => (
                    <span key={m.person.uuid}>
                      {i > 0 ? ', ' : ''}
                      <Link to={`/p/${m.person.uuid}`} className="font-medium text-[var(--text)] hover:text-nonsprimary">
                        {m.person.name}
                      </Link>
                    </span>
                  ))
                ) : item.makerUuid ? (
                  <Link to={`/p/${item.makerUuid}`} className="font-medium text-[var(--text)] hover:text-nonsprimary">
                    {isBook ? item.author : item.director || item.author}
                  </Link>
                ) : (
                  <span className="font-medium text-[var(--text)]">{isBook ? item.author : item.director || item.author}</span>
                )}
              </p>
            )}
            {reviewsPage.count > 0 && <div className="mt-3">{communityRating}</div>}
          </div>

          <div id="section-about" className="flex scroll-mt-20 flex-col gap-5">
            <p className="max-w-2xl text-[15px] leading-7 text-[var(--text)]/85">
              {selectedEdition?.description || altTitleEntry?.overview || item.description || t('noDescription')}
            </p>

            {genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {genres.map((g) => (
                  <span
                    key={g}
                    className="rounded-full bg-[var(--surface)] px-3 py-1 text-xs text-[var(--text-muted)]"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Awards — librarian-curated recognitions (Oscars, Booker, …) for
              this media item; librarians get add/remove controls. */}
          <AwardsSection subject="media" subjectId={item.id} canEdit={isLibrarian(user?.role)} />

          {/* User opinions (StoryGraph-style tags) — crowdsourced from the
              "already finished" flow. Collapsed to a short teaser (all tags
              flattened, plain genre-style chips, clipped to ~2 lines);
              expanding switches to the full facet-grouped sections, each
              chip outlined in its facet's color (e.g. content warnings
              outline red). */}
          {appliedTags.length > 0 && (
            <div>
              <h3 className="mb-2.5 text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
                {t('userOpinions') || 'User opinions'}
              </h3>
              {!tagsExpanded ? (
                <div className="flex max-h-[68px] flex-wrap gap-2 overflow-hidden">
                  {appliedTags.map((tag) => (
                    <span
                      key={tag.id}
                      className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1 text-xs text-[var(--text)]"
                    >
                      {tag.label}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {Object.entries(
                    appliedTags.reduce<Record<string, AppliedTag[]>>((acc, tag) => {
                      (acc[tag.facetKey] ??= []).push(tag)
                      return acc
                    }, {}),
                  ).map(([facetKey, tags]) => (
                    <div key={facetKey}>
                      <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
                        {tags[0].facetLabel}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {tags.map((tag) => (
                          <span
                            key={tag.id}
                            style={{ borderColor: tag.color, color: tag.color, backgroundColor: 'var(--surface)' }}
                            className="rounded-full border px-3 py-1 text-xs font-medium"
                          >
                            {tag.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setTagsExpanded((v) => !v)}
                className="mt-2 flex items-center gap-1 text-[11px] font-medium text-nonsprimary hover:underline"
              >
                {tagsExpanded ? t('showLess') : t('showAll')}
                <IoChevronDown className={`h-3 w-3 transition-transform duration-200 ${tagsExpanded ? 'rotate-180' : ''}`} />
              </button>
            </div>
          )}

          {/* Cast & crew, linked to person pages. Falls back to the old plain
              actor strings only when credits haven't loaded. */}
          {credits && credits.cast.length > 0 && (
            <div id="section-cast" className="scroll-mt-20">
              <h3 className="mb-2.5 text-[10px] uppercase tracking-widest text-[var(--text-muted)]">{t('cast')}</h3>
              <div className="flex flex-wrap gap-2">
                {(castExpanded || credits.cast.length - 7 <= 1 ? credits.cast : credits.cast.slice(0, 7)).map((c) =>
                  personChip(c.person, c.character),
                )}
                {!castExpanded && credits.cast.length - 7 > 1 && (
                  <button
                    type="button"
                    onClick={() => setCastExpanded(true)}
                    className="flex items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1 text-xs text-[var(--text-muted)] transition-colors hover:border-nonsprimary hover:bg-[var(--primary-soft)] hover:text-nonsprimary"
                  >
                    +{credits.cast.length - 7} more
                  </button>
                )}
              </div>
            </div>
          )}
          {crewSection(t('writers') || 'Writers', credits?.writers)}
          {crewSection(t('translators') || 'Translators', credits?.translators)}

          {!credits && !isBook && item.actors && item.actors.length > 0 && (
            <div id="section-cast" className="scroll-mt-20">
              <h3 className="mb-2.5 text-[10px] uppercase tracking-widest text-[var(--text-muted)]">{t('cast')}</h3>
              <div className="flex flex-wrap gap-2">
                {item.actors.map((actor) => (
                  <span
                    key={actor}
                    className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1 text-xs text-[var(--text)]"
                  >
                    {actor}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Episodes (series), grouped by season, each toggleable as watched.
              Collapsed by default — sits right below cast so it doesn't push
              ratings/reviews off-screen on first load. */}
          {isSeries && episodes && (episodes.total > 0 || isLibrarian(user?.role)) && (
            <div id="section-episodes" className="scroll-mt-20">
              {/* One clear card: the title, how far you are, and a way in. The
                  list below opens from here (and from the "Episodes" chip). */}
              <div className="mb-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)]">
                <button
                  onClick={() => setEpisodesOpen((v) => !v)}
                  aria-expanded={episodesOpen}
                  className="flex w-full items-center gap-3 p-4 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text)]">
                        {t('episodes')} <span className="font-normal text-[var(--text-muted)]">({episodes.total})</span>
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        {t('watchedOfTotal', { watched: episodes.watched_count, total: episodes.total })}
                        {' · '}
                        <span className="font-semibold text-nonsprimary">
                          {episodes.total > 0 ? Math.round((episodes.watched_count / episodes.total) * 100) : 0}%
                        </span>
                      </span>
                    </span>
                    <span className="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-[var(--container-2)]">
                      <span
                        className="block h-full rounded-full bg-nonsprimary transition-all"
                        style={{ width: `${Math.max(episodes.total > 0 ? Math.round((episodes.watched_count / episodes.total) * 100) : 0, 2)}%` }}
                      />
                    </span>
                  </span>
                  <IoChevronDown className={`h-5 w-5 flex-shrink-0 text-[var(--text-muted)] transition-transform ${episodesOpen ? 'rotate-180' : ''}`} />
                </button>

                {/* Next up: tick the next episode without opening the list. */}
                {canInteract && episodes.total > 0 && (
                  <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] px-4 py-3">
                    {nextEpisode ? (
                      <>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-semibold uppercase tracking-wider text-nonsprimary">{t('epNextUp')}</span>
                          <span className="block truncate text-sm text-[var(--text)]">
                            <span className="text-[var(--text-muted)]">S{nextEpisode.season} · E{nextEpisode.number} </span>
                            {nextEpisode.title || `${t('season')} ${nextEpisode.season}`}
                          </span>
                        </span>
                        <button
                          onClick={() => toggleWatched(nextEpisode.id, true)}
                          className="flex min-h-[44px] flex-shrink-0 items-center gap-1.5 rounded-xl bg-nonsprimary px-4 text-sm font-medium text-white transition-colors hover:bg-nonsprimaryfocus"
                        >
                          <IoCheckmarkCircleOutline className="h-5 w-5" />
                          {t('markWatched')}
                        </button>
                      </>
                    ) : (
                      <span className="flex items-center gap-2 text-sm text-nonsprimary">
                        <IoCheckmarkCircle className="h-5 w-5" />
                        {t('epAllWatched')}
                      </span>
                    )}
                  </div>
                )}

                {/* Editors: pull episodes TMDB has and the catalog lacks. */}
                {isLibrarian(user?.role) && (
                  <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] px-4 py-3">
                    <span role="status" className={`min-w-0 flex-1 text-xs ${episodesNotice && !episodesNotice.ok ? 'text-red-400' : 'text-[var(--text-muted)]'}`}>
                      {episodesNotice?.text}
                    </span>
                    <button
                      onClick={() => void fetchNewEpisodes()}
                      disabled={fetchingEpisodes}
                      className="flex min-h-[40px] flex-shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-60"
                    >
                      <IoRefreshOutline className={`h-4 w-4 ${fetchingEpisodes ? 'animate-spin' : ''}`} />
                      {t('fetchNewEpisodes')}
                    </button>
                  </div>
                )}
              </div>

              {episodesOpen && (
              <div className="flex flex-col gap-5">
                {episodes.seasons.map((s) => (
                  <div key={s.season}>
                    <h4 className="mb-2 text-sm font-semibold text-[var(--text)]">
                      {t('season')} {s.season}
                      <span className="ml-2 font-normal text-[var(--text-muted)]">
                        {t('episodesCount', { count: s.episodes.length })}
                      </span>
                    </h4>
                    <div className="flex flex-col gap-1.5">
                      {s.episodes.map((ep) => {
                        const watched = !!episodes.watched[ep.id]
                        return (
                          <div
                            key={ep.id}
                            className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2.5"
                          >
                            {ep.still_url ? (
                              <img
                                src={ep.still_url}
                                alt=""
                                loading="lazy"
                                className="h-14 w-24 flex-shrink-0 rounded object-cover"
                              />
                            ) : (
                              <div className="flex h-14 w-24 flex-shrink-0 items-center justify-center rounded bg-[var(--container-2)]">
                                <IoTvOutline className="h-5 w-5 text-[var(--placeholder)]" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-sm text-[var(--text)]">
                                <span className="text-[var(--text-muted)]">{ep.number}. </span>
                                {ep.title || `${t('season')} ${ep.season}`}
                              </p>
                              <p className="mt-0.5 flex flex-wrap gap-2 text-xs text-[var(--text-muted)]">
                                {ep.air_date ? <span>{ep.air_date}</span> : null}
                                {ep.runtime_min ? <span>· {ep.runtime_min} min</span> : null}
                              </p>
                              {ep.overview ? (
                                <p className="mt-1 line-clamp-2 text-xs leading-5 text-[var(--text-muted)]">{ep.overview}</p>
                              ) : null}
                            </div>
                            {canInteract && (
                              <button
                                onClick={() => toggleWatched(ep.id, !watched)}
                                title={watched ? t('watched') : t('markWatched')}
                                aria-label={watched ? t('watched') : t('markWatched')}
                                className={`-m-2.5 flex-shrink-0 p-2.5 transition-colors ${
                                  watched ? 'text-nonsprimary' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                                }`}
                              >
                                {watched ? (
                                  <IoCheckmarkCircle className="h-6 w-6" />
                                ) : (
                                  <IoCheckmarkCircleOutline className="h-6 w-6" />
                                )}
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
              )}
            </div>
          )}

          {/* Book metadata — all available catalog fields (ISBN, pages, …). */}
          {isBook && (() => {
            const rows: [string, ReactNode][] = []
            const isbn = selectedEdition?.isbn13 || selectedEdition?.isbn10 || item.isbn
            const pages = selectedEdition?.pages || item.pages
            if (isbn) rows.push(['ISBN', isbn])
            if (pages) rows.push([t('pages') || 'Pages', pages])
            if (selectedEdition?.publisher) rows.push([t('publisher') || 'Publisher', selectedEdition.publisher])
            if (selectedEdition?.published_year) rows.push([t('publishedYear') || 'Published', selectedEdition.published_year])
            if (selectedEdition?.language) rows.push([t('language') || 'Language', selectedEdition.language.toUpperCase()])
            if (item.year) rows.push([t('firstPublished') || 'First published', item.year])
            if (item.originalLanguage) rows.push([t('originalLanguage') || 'Original language', item.originalLanguage])
            if (item.titleEn && item.titleEn !== item.title) rows.push([t('originalTitle') || 'Original title', item.titleEn])
            if (item.workId) {
              rows.push([
                'OpenLibrary',
                <a href={`https://openlibrary.org${item.workId}`} target="_blank" rel="noreferrer" className="text-nonsprimary hover:underline">
                  {item.workId.replace('/works/', '')}
                </a>,
              ])
            }
            if (rows.length === 0) return null
            return (
              <div>
                <h3 className="mb-2.5 text-[10px] uppercase tracking-widest text-[var(--text-muted)]">{t('details') || 'Details'}</h3>
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
                  {rows.map(([k, v]) => (
                    <Fragment key={k}>
                      <dt className="text-[var(--text-muted)]">{k}</dt>
                      <dd className="break-words text-[var(--text)]">{v}</dd>
                    </Fragment>
                  ))}
                </dl>
              </div>
            )
          })()}

          {/* Editions (Goodreads-style). Each edition is selectable — selecting
              one drives the page (cover/details) and is reflected in the URL
              (?e=<edition-uuid>) so it's shareable; if the book is on the user's
              shelf it's also saved as the edition they're reading. An ISBN box
              jumps to a specific printing. */}
          {isBook && editions.length > 0 && (() => {
            const find = isbnFind.replace(/[^0-9Xx]/g, '')
            const shown = find
              ? editions.filter((e) => (e.isbn13 || '').includes(find) || (e.isbn10 || '').includes(find))
              : editions
            // More to load only matters in the unfiltered view (the ISBN find
            // searches the editions already loaded).
            const hasMore = !find && editions.length < editionsTotal
            return (
              <div id="section-editions" className="scroll-mt-20">
                <div className="mb-2.5 flex items-center justify-between gap-3">
                  <h3 className="text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
                    {t('editions') || 'Editions'} ({editionsTotal})
                  </h3>
                  <input
                    value={isbnFind}
                    onChange={(e) => setIsbnFind(e.target.value)}
                    placeholder={t('findByIsbn')}
                    className="h-8 w-40 rounded-lg border border-[var(--border-subtle)] bg-[var(--input)] px-2.5 text-xs text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
                  />
                </div>
                <p className="mb-2 text-xs text-[var(--text-muted)]">{t('selectEditionHint')}</p>
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Scroll left"
                    onClick={() => scrollEditions(-1)}
                    className="absolute -left-3 top-[38%] z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--container)] text-[var(--text)] shadow-md transition-colors hover:bg-[var(--surface-hover)] sm:flex"
                  >
                    <IoChevronBack className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Scroll right"
                    onClick={() => scrollEditions(1)}
                    className="absolute -right-3 top-[38%] z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--container)] text-[var(--text)] shadow-md transition-colors hover:bg-[var(--surface-hover)] sm:flex"
                  >
                    <IoChevronForward className="h-5 w-5" />
                  </button>
                  <div ref={editionsRef} className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3">
                  {shown.map((e) => {
                    const selected = selectedEdition?.id === e.id
                    return (
                      <div key={e.id} className="w-40 flex-shrink-0">
                        <div
                          className={`flex flex-col overflow-hidden rounded-xl border transition-colors ${
                            selected ? 'border-nonsprimary/60 bg-[var(--surface)]' : 'border-[var(--border-subtle)] bg-[var(--surface)]'
                          }`}
                        >
                          <button onClick={() => chooseEdition(e)} className="block" title={e.title || item.title}>
                            <div className="relative flex aspect-[2/3] w-full items-center justify-center overflow-hidden bg-[var(--container-2)]">
                              {/* Fall back to the work cover so an edition without its own
                                  cover still shows one instead of a blank box. */}
                              <BookCover url={e.cover_url || item.coverUrl} title={e.title || item.title} author={item.author} />
                              {e.language && (
                                <span className="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white backdrop-blur-sm">
                                  {e.language}
                                </span>
                              )}
                              {/* Bookmark pinned to the top-right of the cover. */}
                              {selected && (
                                <span className="pointer-events-none" style={{ position: 'absolute', top: -8, right: 10, width: 36, height: 46 }}>
                                  <IoBookmark style={{ position: 'absolute', top: 0, left: 0, width: 36, height: 46, color: '#111' }} />
                                  <IoBookmarkOutline style={{ position: 'absolute', top: 0, left: 0, width: 36, height: 46, color: 'rgba(103,104,171,0.55)' }} />
                                </span>
                              )}
                            </div>
                          </button>
                          <div className="flex flex-1 flex-col p-2.5">
                            <p className="truncate text-sm text-[var(--text)]">{e.title || item.title}</p>
                            <p className="mt-0.5 min-h-[1rem] truncate text-xs text-[var(--text-muted)]">
                              {[
                                e.publisher,
                                e.published_year || undefined,
                                e.pages ? t('pagesCount', { count: e.pages }) : undefined,
                              ]
                                .filter(Boolean)
                                .join(' · ') || ' '}
                            </p>
                            <p className="mt-0.5 min-h-[0.95rem] truncate text-[11px] text-[var(--text-muted)]">
                              {e.isbn13 || e.isbn10 ? `ISBN ${e.isbn13 || e.isbn10}` : ' '}
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                    {hasMore && (
                      <div className="flex w-40 flex-shrink-0 items-center justify-center">
                        <button
                          type="button"
                          onClick={loadMoreEditions}
                          disabled={editionsLoadingMore}
                          className="flex aspect-[2/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] text-sm font-medium text-[var(--text-muted)] transition-colors hover:border-nonsprimary hover:text-nonsprimary disabled:opacity-50"
                        >
                          <IoChevronForward className="h-5 w-5" />
                          {editionsLoadingMore ? (t('loading') || 'Loading…') : (t('loadMore') || 'Load more')}
                        </button>
                      </div>
                    )}
                    {shown.length === 0 && <p className="text-xs text-[var(--text-muted)]">{t('noResults')}</p>}
                  </div>
                </div>
              </div>
            )
          })()}

          {/* ── Connections: series, universe, adaptations ── */}
          {mediaNumId && <ConnectionsPanel mediaId={mediaNumId} />}

          {/* ── You might also like (AI) ── */}
          {mediaNumId && <RecommendationsPanel mediaId={mediaNumId} initialData={initialRecommendations} />}

          {/* ── Reviews & ratings (inline in the main flow) ── */}
          <div id="section-reviews" className="flex scroll-mt-20 flex-col gap-5">
              <div className="-mx-4 md:mx-0 rounded-none md:rounded-2xl border-y md:border border-[var(--border-subtle)] bg-[var(--surface)] p-0 md:p-5">
                <div className="px-4 py-4 md:p-0">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-[10px] uppercase tracking-widest text-[var(--text-muted)]">{t('yourReview')}</h3>
                  </div>

                  <div
                    onClick={canInteract ? undefined : () => openLogin('shelf')}
                    className={canInteract ? undefined : 'inline-block cursor-pointer'}
                  >
                    <StarsSelector initialValue={canInteract ? userRating : 0} onChange={handleRatingChange} onClear={handleRatingClear} isEditable={canInteract} />
                  </div>

                  {!canInteract ? (
                    <p
                      onClick={() => openLogin('shelf')}
                      className="mt-3 cursor-pointer text-sm italic text-[var(--placeholder)] hover:text-[var(--text-muted)] transition-colors"
                    >
                      {t('signInToRateHint')}
                    </p>
                  ) : editingReview ? (
                    <div className="mt-3 flex flex-col gap-2">
                      <ReviewEditor
                        value={userReview}
                        onChange={(html) => { setUserReview(html); setReviewSaved(false) }}
                        autoFocus
                        placeholder={t('reviewPlaceholder', { type: isBook ? t('book').toLowerCase() : t('film').toLowerCase() })}
                      />
                      <div className="flex items-center justify-end gap-3">
                        {reviewSaved && <span className="text-xs text-[var(--text-muted)]">{t('saved') || 'Saved'}</span>}
                        <button
                          onClick={() => { setUserReview(item.review ?? ''); setEditingReview(false) }}
                          className="rounded-lg border border-[var(--border-subtle)] px-4 py-1.5 text-sm text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
                        >
                          {t('cancel')}
                        </button>
                        <button
                          onClick={async () => { await saveReview(); setEditingReview(false) }}
                          disabled={reviewSaving || userReview === (item.review ?? '')}
                          className="rounded-lg bg-nonsprimary px-4 py-1.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                        >
                          {reviewSaving ? t('saving') || 'Saving…' : t('saveReview') || 'Save'}
                        </button>
                      </div>
                    </div>
                  ) : userReview ? (
                    <ReviewContent
                      content={userReview}
                      onClick={() => setEditingReview(true)}
                      className="mt-3 cursor-text text-sm leading-7 text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
                    />
                  ) : (
                    <p
                      onClick={() => setEditingReview(true)}
                      className="mt-3 cursor-text text-sm italic text-[var(--placeholder)] hover:text-[var(--text-muted)] transition-colors"
                    >
                      {t('reviewPlaceholder', { type: isBook ? t('book').toLowerCase() : t('film').toLowerCase() })}
                    </p>
                  )}
                </div>
              </div>

              {/* ── Private note & Friends — signed-in only ── */}
              {canInteract && (
                <>
              {/* ── Private note ── */}
              {status !== null && (
                <div id="private-note-section" className="group relative -mx-4 md:mx-0 rounded-none md:rounded-2xl border-y md:border border-[var(--border-subtle)] bg-[var(--surface)] p-0 md:p-5">
                  <div className="px-4 py-4 md:p-0">
                    <div className="mb-3 flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
                      <FiClipboard className="h-3.5 w-3.5" />
                      {t('privateNote')}
                    </div>

                    {editingNote ? (
                      <div className="flex flex-col gap-3">
                        <textarea
                          autoFocus
                          value={noteEditText}
                          onChange={(e) => setNoteEditText(e.target.value)}
                          rows={4}
                          placeholder={t('privateNotePlaceholder')}
                          className="w-full resize-none rounded-md border-0 bg-black/[.04] dark:bg-white/[.04] px-2 py-1 text-sm leading-7 text-[var(--text-muted)] placeholder:text-[var(--placeholder)] focus:outline-none focus:bg-black/[.07] dark:focus:bg-white/[.07] transition-colors"
                        />
                        <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                          <IoLockClosedOutline className="h-3 w-3 flex-shrink-0" />
                          {t('onlyVisibleToYou')}
                        </p>
                        <div className="flex items-center justify-end gap-3">
                          <button
                            onClick={() => setEditingNote(false)}
                            className="rounded-lg border border-[var(--border-subtle)] px-4 py-1.5 text-sm text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
                          >
                            {t('cancel')}
                          </button>
                          <button
                            onClick={saveNote}
                            disabled={noteSaving || noteEditText === userNote}
                            className="rounded-lg bg-nonsprimary px-4 py-1.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                          >
                            {noteSaving ? t('saving') : t('save')}
                          </button>
                        </div>
                      </div>
                    ) : userNote ? (
                      <>
                        <p onClick={() => { setNoteEditText(userNote); setEditingNote(true) }} className="cursor-text pr-7 text-sm leading-7 text-[var(--text-muted)] hover:text-[var(--text)] transition-colors">{userNote}</p>
                        <button
                          onClick={() => { setNoteEditText(userNote); setEditingNote(true) }}
                          className="absolute right-3 top-3 md:right-5 md:top-5 rounded-lg p-1 text-[var(--text-muted)] transition-opacity opacity-100 md:opacity-0 md:group-hover:opacity-100 hover:text-[var(--text)]"
                        >
                          <IoPencilOutline className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <p
                        onClick={() => { setNoteEditText(''); setEditingNote(true) }}
                        className="cursor-text text-sm italic text-[var(--placeholder)] hover:text-[var(--text-muted)] transition-colors"
                      >
                        {t('addPrivateNote')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* ── Friends rating ── */}
              <div className="-mx-4 md:mx-0 rounded-none md:rounded-2xl border-y md:border border-[var(--border-subtle)] bg-[var(--surface)] p-0 md:p-5">
                <div className="px-4 py-4 md:p-0">
                  <h3 className="mb-3 text-[10px] uppercase tracking-widest text-[var(--text-muted)]">Friends</h3>
                  {!friendsLoaded ? (
                    <p className="text-sm text-[var(--placeholder)]">{t('loading')}</p>
                  ) : friendReviews.length === 0 && friendStatuses.length === 0 ? (
                    <p className="text-sm text-[var(--placeholder)]">No friends have added this yet.</p>
                  ) : (
                    <div className="flex flex-col divide-y divide-[var(--border-subtle)]">
                      {friendReviews.map((r) => {
                        const s = friendStatuses.find((s) => s.userId === r.userId)
                        const f = {
                          handle: r.username ?? `user-${r.userId}`,
                          name: r.name || r.username || 'Friend',
                          rating: r.value,
                          review: r.review ?? null,
                          avatarUrl: r.avatarUrl ?? null,
                          userId: r.userId,
                          status: s?.status,
                        }
                        return <FriendRatingRow key={r.userId} f={f} mediaType={item.type} t={t} />
                      })}
                      {/* Friends who shelved the item but haven't rated/reviewed it yet */}
                      {friendStatuses
                        .filter((s) => !friendReviews.some((r) => r.userId === s.userId))
                        .map((s) => {
                          const f = {
                            handle: s.username ?? `user-${s.userId}`,
                            name: s.name || s.username || 'Friend',
                            rating: 0,
                            review: null,
                            avatarUrl: s.avatarUrl ?? null,
                            userId: s.userId,
                            status: s.status,
                          }
                          return <FriendRatingRow key={s.userId} f={f} mediaType={item.type} t={t} />
                        })}
                    </div>
                  )}
                </div>
              </div>
                </>
              )}

              {/* ── Community rating — public catalog data, always visible ── */}
              <div ref={commSectionRef} style={{ scrollMarginTop: 88 }} className="-mx-4 md:mx-0 rounded-none md:rounded-2xl border-y md:border border-[var(--border-subtle)] bg-[var(--surface)] p-0 md:p-5">
              <div className="px-4 py-4 md:p-0">
                {/* title + avg side by side; avg floats right below the title */}
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div className="flex flex-col gap-3">
                    <h3 className="text-[10px] uppercase tracking-widest text-[var(--text-muted)]">Community</h3>
                    {/* sort chips + checkbox */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['newest', 'oldest', 'high', 'low'] as const).map((s) => (
                        <button
                          key={s}
                          onClick={() => { setCommSort(s); setCommPage(0) }}
                          className={`rounded-full px-3 py-1 text-xs transition-colors ${
                            commSort === s
                              ? 'bg-[var(--primary-soft)] text-nonsprimary'
                              : 'border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border)] hover:text-[var(--text)]'
                          }`}
                        >
                          {s === 'newest' ? 'Newest' : s === 'oldest' ? 'Oldest' : s === 'high' ? 'High ★' : 'Low ★'}
                        </button>
                      ))}
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text)]">
                        <input
                          type="checkbox"
                          checked={commWithReview}
                          onChange={(e) => {
                            const checked = e.target.checked
                            setCommWithReview(checked)
                            if (!checked) setCommDetailedOnly(false)
                            setCommPage(0)
                          }}
                          className="h-3.5 w-3.5 rounded accent-nonsprimary"
                        />
                        With a review
                      </label>
                      {commWithReview && (
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text)]">
                          <input
                            type="checkbox"
                            checked={commDetailedOnly}
                            onChange={(e) => { setCommDetailedOnly(e.target.checked); setCommPage(0) }}
                            className="h-3.5 w-3.5 rounded accent-nonsprimary"
                          />
                          Only detailed reviews
                        </label>
                      )}
                    </div>
                  </div>
                  <div className="flex-shrink-0 text-right">
                    <span className="text-3xl font-bold leading-none text-[var(--text)]">
                      {reviewsPage.count > 0 ? (reviewsPage.average / 2).toFixed(1) : '—'}
                    </span>
                    <div className="mt-1 flex justify-end">
                      <StarsSelector initialValue={reviewsPage.average} isEditable={false} size="sm" />
                    </div>
                    <span className="mt-0.5 block text-xs text-[var(--text-muted)]">{t('ratingsCountLabel', { n: reviewsPage.count.toLocaleString() })}</span>
                  </div>
                </div>

                {reviewsLoading && commPageItems.length === 0 ? (
                  <p className="py-4 text-center text-sm text-[var(--text-muted)]">{t('loading')}</p>
                ) : reviewsPage.total === 0 ? (
                  <p className="py-4 text-center text-sm text-[var(--placeholder)]">
                    {commWithReview ? 'No written reviews yet.' : 'No ratings yet.'}
                  </p>
                ) : (
                  <>
                    {/* top pagination */}
                    {totalCommPages > 1 && (
                      <div className="mb-4 flex items-center justify-center gap-1.5">
                        <button onClick={() => goCommPage(commPage - 1)} disabled={commPage === 0} className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--border-subtle)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                        </button>
                        <div className="relative flex h-9 w-9 -rotate-1 items-center justify-center rounded-br-lg rounded-tl-lg border border-[var(--border)] bg-[var(--container)] text-sm font-medium text-[var(--text)] shadow-md">
                          <span className="rotate-1">{commPage + 1}</span>
                        </div>
                        <button onClick={() => goCommPage(commPage + 1)} disabled={commPage >= totalCommPages - 1} className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--border-subtle)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                        </button>
                      </div>
                    )}

                    {/* reviews list */}
                    <div className="flex flex-col divide-y divide-[var(--border-subtle)]">
                      {commPageItems.map((r) => {
                        const display = r.name || r.username || 'User'
                        return (
                          <div
                            key={r.userId}
                            id={`review-${r.id}`}
                            className={`-mx-2 rounded-lg px-2 py-4 transition-colors duration-700 first:pt-0 last:pb-0 ${
                              highlightReview === r.id ? 'bg-nonsprimary/15 ring-1 ring-nonsprimary/40' : ''
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              {r.avatarUrl ? (
                                <img src={r.avatarUrl} alt="" loading="lazy" className="h-7 w-7 flex-shrink-0 rounded-full object-cover" />
                              ) : (
                                <span className="flex-shrink-0 overflow-hidden rounded-full" style={{ width: 28, height: 28 }}>
                                  <BoringAvatar size={28} name={`user-${r.userId}`} />
                                </span>
                              )}
                              {r.username ? (
                                <Link to={userPath(r.username)} className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text)] hover:text-nonsprimary">{display}</Link>
                              ) : (
                                <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text)]">{display}</span>
                              )}
                              {r.value > 0 && <StarsSelector initialValue={r.value} isEditable={false} size="sm" />}
                              <span className="text-xs text-[var(--text-muted)]">{reviewDate(r.updatedAt)}</span>
                              {/* Copy / reply / report. Reply opens the review's thread (sign-in needed). */}
                              {r.review && (
                                <CommentMenu
                                  body={r.review}
                                  onReply={() => (user && r.id > 0 ? setOpenReviewComments(r.id) : openLogin())}
                                />
                              )}
                            </div>
                            {r.review && <ReviewContent content={r.review} className="mt-2 pl-10 text-sm leading-6 text-[var(--text)]/85" />}
                            {/* Like/comment a review — signed-in only (the endpoints are
                                auth-only). Likes here share their tally with the feed post
                                that echoes this review; the comment thread is its own. */}
                            {user && r.id > 0 && (
                              <div className="mt-2 flex items-center gap-4 pl-10 text-xs">
                                <>
                                    <LikeButton reviewId={r.id} />
                                    <button
                                      onClick={() => setOpenReviewComments((cur) => (cur === r.id ? null : r.id))}
                                      className={`inline-flex items-center gap-1.5 font-medium transition-colors ${
                                        openReviewComments === r.id ? 'text-nonsprimary' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                                      }`}
                                    >
                                      <IoChatbubbleOutline className="h-4 w-4" />
                                      {(reviewCommentCounts[String(r.id)] ?? 0) > 0
                                        ? reviewCommentCounts[String(r.id)]
                                        : t('comment')}
                                    </button>
                                </>
                              </div>
                            )}
                            {user && openReviewComments === r.id && (
                              <div className="mt-1 pl-10">
                                <CommentThread
                                  reviewId={r.id}
                                  onCountChange={(n) => setReviewCommentCounts((prev) => ({ ...prev, [String(r.id)]: n }))}
                                />
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {/* bottom pagination */}
                    {totalCommPages > 1 && (
                      <div className="mt-4 flex items-center justify-center gap-1.5">
                        <button onClick={() => goCommPage(commPage - 1)} disabled={commPage === 0} className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--border-subtle)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                        </button>
                        <div className="relative flex h-9 w-9 -rotate-1 items-center justify-center rounded-br-lg rounded-tl-lg border border-[var(--border)] bg-[var(--container)] text-sm font-medium text-[var(--text)] shadow-md">
                          <span className="rotate-1">{commPage + 1}</span>
                        </div>
                        <button onClick={() => goCommPage(commPage + 1)} disabled={commPage >= totalCommPages - 1} className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--border-subtle)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
              </div>
            </div>
        </div>
      </div>

      {item && (
        <ShareModal
          isOpen={shareOpen}
          item={item}
          coverUrl={coverUrl}
          title={displayTitle}
          author={displayAuthor}
          totalPages={totalPages}
          rating={userRating}
          review={userReview}
          status={status}
          onClose={() => setShareOpen(false)}
        />
      )}

      <ProgressModal
        isOpen={progressOpen}
        item={item}
        total={totalPages}
        customPages={customPages}
        onCustomPagesChange={setCustomPages}
        onClose={() => { setProgressOpen(false); setProgressRefresh((n) => n + 1) }}
        onFinish={() => { setProgressOpen(false); setFinishOpen(true) }}
        onDnf={() => { setProgressOpen(false); setDnfOpen(true) }}
      />
      <FinishModal
        isOpen={finishOpen}
        item={item}
        onClose={() => setFinishOpen(false)}
        onFinished={() => { setFinishOpen(false); setProgressRefresh((n) => n + 1); loadItem() }}
      />
      <DnfModal
        isOpen={dnfOpen}
        item={item}
        onClose={() => setDnfOpen(false)}
        onDone={() => { setDnfOpen(false); setProgressRefresh((n) => n + 1); loadItem() }}
      />
      <MediaModal
        isOpen={editing}
        catalogOnly
        withEditions
        suggestionMode={!isLibrarian(user?.role)}
        mediaUuid={item.uuid}
        initialData={item}
        onClose={() => { setEditing(false); loadItem() }}
        onSave={async (data) => {
          setEditing(false)
          if (isLibrarian(user?.role)) {
            await librarianService.updateMedia(item.id, data)
            // The /b and /m pages serve from Next's server-side data cache
            // (revalidate: 3600 in serverApi.ts) — without this, a reload right
            // after saving still shows the pre-edit genres/synopsis/etc. for up
            // to an hour, even with a hard refresh (that only busts the browser
            // cache, not Next's). Best-effort: a failed revalidation just means
            // the cache catches up on its own hourly schedule.
            fetch('/api/revalidate-media', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ type: item.type, id: item.id, uuid: item.uuid }),
            }).catch(() => {})
            loadItem()
          } else {
            const genreNames = Array.isArray(data.genre) ? data.genre : data.genre ? [data.genre] : []
            await suggestionService.submit('update_media', item.uuid ?? String(item.id), {
              type: data.type, title: data.title, original_title: data.titleEn || '',
              author: data.author || data.director || '', director: data.director || '',
              year: data.year || 0, genre_names: genreNames, cover_url: data.coverUrl || '',
              description: data.description || '', pages: data.pages || 0,
              duration_min: data.duration ? parseInt(data.duration, 10) || 0 : 0,
              isbn: data.isbn || '',
            })
            flashSuggestion()
          }
        }}
      />
      {suggestionToast && (
        <div className="fixed bottom-28 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-600 shadow-lg backdrop-blur-sm lg:bottom-6">
          {suggestionToast}
        </div>
      )}
    </Layout>
  )
}

function FriendRatingRow({ f, mediaType, t }: {
  f: { handle: string; name: string; rating: number; review: string | null; avatarUrl: string | null; userId: number; status?: ShelfStatus }
  mediaType: MediaItem['type']
  t: (key: string, vars?: Record<string, string | number>) => string
}) {
  const hasRating = f.rating > 0 || !!f.review
  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        {f.avatarUrl ? (
          <img src={f.avatarUrl} alt={f.name} loading="lazy" className="h-7 w-7 flex-shrink-0 rounded-full object-cover" />
        ) : (
          <BoringAvatar size={28} name={`user-${f.userId}`} />
        )}
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text)]">{f.name}</span>
        {hasRating ? (
          <StarsSelector initialValue={f.rating} isEditable={false} size="sm" />
        ) : f.status ? (
          <span
            className="flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium text-white"
            style={{ backgroundColor: STATUS_COLOR[f.status] }}
          >
            {statusLabel(mediaType, f.status, t)}
          </span>
        ) : null}
      </div>
      {f.review && (
        <ReviewContent content={f.review} className="mt-2 pl-10 text-sm leading-6 text-[var(--text)]/85" />
      )}
      {hasRating && f.status && (
        <p className="mt-1 pl-10 text-[11px] text-[var(--text-muted)]">{statusLabel(mediaType, f.status, t)}</p>
      )}
    </div>
  )
}
