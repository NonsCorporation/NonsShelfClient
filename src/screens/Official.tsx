'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  IoCheckmarkCircle,
  IoGridOutline,
  IoListOutline,
  IoNewspaperOutline,
  IoTrophyOutline,
} from 'react-icons/io5'
import Layout from '@/components/layout/Layout'
import ListCard from '@/components/discover/ListCard'
import OfficialBadge from '@/components/official/OfficialBadge'
import { BoardPreview } from '@/components/bingo/BingoGrid'
import { KindTag } from '@/components/bingo/BingoParts'
import PostCard from '@/components/feed/PostCard'
import { Link } from '@/lib/router'
import { bingoPath, doneCount, progressMask, useBingos, type Bingo } from '@/lib/bingo'
import { challengeTitle, goalLabel, isGoalChallenge } from '@/lib/challenge'
import { challengeService } from '@/services/challengeService'
import { bingoApi } from '@/services/bingoService'
import { listService } from '@/services/listService'
import { getOfficialPosts, type Activity } from '@/services/activityService'
import { getCommentCounts } from '@/services/commentService'
import { libraryService } from '@/services/libraryService'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import type { Challenge, CuratedListDiscoverEntry, MediaItem } from '@/types'

type Tab = 'all' | 'posts' | 'challenges' | 'bingos' | 'lists'

// /official — SomeShelf's curated hub: official posts, challenges, bingos and
// lists in one place. Official items carry no personal author identity.
export default function Official() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [tab, setTab] = useState<Tab>('all')
  const [posts, setPosts] = useState<Activity[] | null>(null)
  const [commentCounts, setCommentCounts] = useState<Record<number, number>>({})
  const [challenges, setChallenges] = useState<Challenge[] | null>(null)
  const [boards, setBoards] = useState<Bingo[] | null>(null)
  const [lists, setLists] = useState<CuratedListDiscoverEntry[] | null>(null)
  const [myLibrary, setMyLibrary] = useState<MediaItem[]>([])

  useEffect(() => {
    let alive = true
    getOfficialPosts()
      .then((p) => {
        if (!alive) return
        setPosts(p)
        const ids = p.map((item) => item.postId).filter((id) => id > 0)
        if (ids.length > 0) {
          getCommentCounts(ids)
            .then((counts) => alive && setCommentCounts(counts))
            .catch(() => {})
        }
      })
      .catch(() => alive && setPosts([]))
    challengeService
      .listChallenges()
      .then(
        (all) =>
          alive &&
          setChallenges(
            all
              .filter((c) => c.official)
              .sort((a, b) => Number(isGoalChallenge(b)) - Number(isGoalChallenge(a))),
          ),
      )
      .catch(() => alive && setChallenges([]))
    bingoApi
      .official()
      .then((b) => alive && setBoards(b))
      .catch(() => alive && setBoards([]))
    listService
      .officialLists()
      .then((l) => alive && setLists(l))
      .catch(() => alive && setLists([]))
    return () => {
      alive = false
    }
  }, [])

  // Load viewer's library so works mentioned in official posts reflect shelf state.
  useEffect(() => {
    if (!user) {
      setMyLibrary([])
      return
    }
    let alive = true
    libraryService
      .getItems()
      .then((items) => alive && setMyLibrary(items))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [user])

  const myByMedia = useMemo(() => {
    const m = new Map<number, MediaItem>()
    for (const item of myLibrary) m.set(Number(item.id), item)
    return m
  }, [myLibrary])

  const handleShelfChange = (updated: MediaItem) => {
    setMyLibrary((prev) => {
      const exists = prev.some((it) => it.id === updated.id)
      return exists ? prev.map((it) => (it.id === updated.id ? updated : it)) : [updated, ...prev]
    })
  }

  const tabs: { id: Tab; label: string; count?: number | null; icon?: ReactNode }[] = [
    { id: 'all', label: t('all') },
    { id: 'posts', label: t('officialPosts'), count: posts?.length ?? null, icon: <IoNewspaperOutline className="h-3.5 w-3.5" /> },
    { id: 'challenges', label: t('officialChallenges'), count: challenges?.length ?? null, icon: <IoTrophyOutline className="h-3.5 w-3.5" /> },
    { id: 'bingos', label: t('officialBingos'), count: boards?.length ?? null, icon: <IoGridOutline className="h-3.5 w-3.5" /> },
    { id: 'lists', label: t('officialLists'), count: lists?.length ?? null, icon: <IoListOutline className="h-3.5 w-3.5" /> },
  ]

  const showPosts = tab === 'posts' || (tab === 'all' && (posts === null || posts.length > 0))
  const showChallenges = tab === 'challenges' || (tab === 'all' && (challenges === null || challenges.length > 0))
  const showBingos = tab === 'bingos' || (tab === 'all' && (boards === null || boards.length > 0))
  const showLists = tab === 'lists' || (tab === 'all' && (lists === null || lists.length > 0))

  const allLoadedEmpty =
    tab === 'all' &&
    posts !== null &&
    challenges !== null &&
    boards !== null &&
    lists !== null &&
    posts.length === 0 &&
    challenges.length === 0 &&
    boards.length === 0 &&
    lists.length === 0

  return (
    <Layout>
      <div className="mx-auto max-w-5xl">
        {/* Branded header — SomeShelf's own curated channel */}
        <header className="mb-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
            <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-full ring-2 ring-[var(--primary-soft)] sm:h-16 sm:w-16">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/shelf.svg" alt="SomeShelf" className="h-full w-full object-cover" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">SomeShelf</h1>
                <OfficialBadge className="!px-2.5 !py-0.5 !text-[11px]" />
              </div>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)]">
                {t('officialSubtitle')}
              </p>
            </div>
          </div>

          {/* Filter bar */}
          <nav
            aria-label={t('officialTitle')}
            className="mt-6 flex items-center gap-1.5 overflow-x-auto border-b border-[var(--divider)] pb-3"
          >
            {tabs.map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--container-2)] text-[var(--text)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="ml-0.5 text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
                      {item.count}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </header>

        {allLoadedEmpty && (
          <p className="rounded-2xl border border-dashed border-[var(--border)] py-12 text-center text-sm text-[var(--text-muted)]">
            {t('officialEmpty')}
          </p>
        )}

        {showPosts && (
          <Section
            title={t('officialPosts')}
            count={posts?.length}
            items={posts}
            empty={t('officialEmpty')}
            skeleton={<PostsSkeleton />}
            action={
              tab === 'all' && posts && posts.length > 3 ? (
                <button
                  type="button"
                  onClick={() => setTab('posts')}
                  className="text-xs font-medium text-nonsprimary hover:underline"
                >
                  {t('viewAll')}
                </button>
              ) : undefined
            }
          >
            <div className="max-w-2xl space-y-6">
              {(tab === 'all' ? posts?.slice(0, 3) : posts)?.map((p) => (
                <PostCard
                  key={p.id}
                  a={p}
                  commentCount={commentCounts[p.postId] ?? 0}
                  myByMedia={myByMedia}
                  onShelfChange={handleShelfChange}
                  onCountChange={(postId, n) =>
                    setCommentCounts((prev) => ({ ...prev, [postId]: n }))
                  }
                  onDeleted={(postId) =>
                    setPosts((prev) => prev?.filter((x) => x.postId !== postId) ?? null)
                  }
                />
              ))}
            </div>
          </Section>
        )}

        {showChallenges && (
          <Section
            title={t('officialChallenges')}
            count={challenges?.length}
            items={challenges}
            empty={t('officialEmpty')}
            skeleton={<GridSkeleton cols="grid-cols-1 md:grid-cols-2" count={2} height="h-32" />}
          >
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {challenges?.map((c) => (
                <ChallengeTile key={c.id} challenge={c} />
              ))}
            </div>
          </Section>
        )}

        {showBingos && (
          <Section
            title={t('officialBingos')}
            count={boards?.length}
            items={boards}
            empty={t('officialEmpty')}
            skeleton={<GridSkeleton cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" count={4} height="h-56" />}
          >
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
              {boards?.map((b) => (
                <BingoTile key={b.id} board={b} />
              ))}
            </div>
          </Section>
        )}

        {showLists && (
          <Section
            title={t('officialLists')}
            count={lists?.length}
            items={lists}
            empty={t('officialEmpty')}
            skeleton={<GridSkeleton cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" count={4} height="h-52" />}
          >
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
              {lists?.map((l) => (
                <ListCard key={l.id} list={l} />
              ))}
            </div>
          </Section>
        )}
      </div>
    </Layout>
  )
}

function Section({
  title,
  count,
  items,
  empty,
  skeleton,
  action,
  children,
}: {
  title: string
  count?: number
  items: unknown[] | null
  empty: string
  skeleton: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="mb-10">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {title}
          </h2>
          {typeof count === 'number' && count > 0 && (
            <span className="rounded-full bg-[var(--container-2)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
              {count}
            </span>
          )}
        </div>
        {action}
      </div>
      {items === null ? (
        skeleton
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--border)] py-8 text-center text-sm text-[var(--text-muted)]">
          {empty}
        </p>
      ) : (
        children
      )}
    </section>
  )
}

function PostsSkeleton() {
  return (
    <div className="max-w-2xl animate-pulse space-y-5">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-full bg-[var(--container-2)]" />
          <div className="h-3.5 w-32 rounded bg-[var(--container-2)]" />
        </div>
        <div className="h-28 rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)]" />
      </div>
    </div>
  )
}

function GridSkeleton({ cols, count, height }: { cols: string; count: number; height: string }) {
  return (
    <div className={`grid animate-pulse gap-3.5 ${cols}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className={`${height} rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)]`}
        />
      ))}
    </div>
  )
}

function ChallengeTile({ challenge }: { challenge: Challenge }) {
  const { t } = useLanguage()
  const hasProgress = challenge.joined && (challenge.target ?? 0) > 0
  const pct = hasProgress ? Math.min(100, Math.round(((challenge.progress ?? 0) / challenge.target!) * 100)) : 0
  return (
    <Link
      to={`/challenge/${challenge.uuid}`}
      className="group flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] p-4 transition-colors hover:border-[var(--border)]"
    >
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 truncate text-base font-semibold text-[var(--text)] transition-colors group-hover:text-nonsprimary">
            {challengeTitle(t, challenge)}
          </p>
          {challenge.joined ? (
            <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
              <IoCheckmarkCircle className="h-3 w-3" />
              {t('joined')}
            </span>
          ) : (
            <OfficialBadge className="flex-shrink-0" />
          )}
        </div>
        {challenge.description && (
          <p className="line-clamp-2 text-sm leading-relaxed text-[var(--text-muted)]">
            {challenge.description}
          </p>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          {!isGoalChallenge(challenge) && (
            <span className="rounded-full bg-[var(--container-2)] px-2.5 py-0.5">
              {t('goal')}: {goalLabel(t, challenge)}
            </span>
          )}
          <span className="rounded-full bg-[var(--container-2)] px-2.5 py-0.5 tabular-nums">
            {t('nParticipants', { n: challenge.participants })}
          </span>
        </div>

        {hasProgress && (
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span className="tabular-nums">
                {challenge.progress ?? 0} / {challenge.target}
              </span>
              <span className="font-semibold tabular-nums text-nonsprimary">{pct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--container-2)]">
              <div className="h-full rounded-full bg-nonsprimary transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </div>
    </Link>
  )
}

function BingoTile({ board }: { board: Bingo }) {
  const { t } = useLanguage()
  const { runs } = useBingos()
  const run = runs[board.id]?.at(-1)
  const current = run && run.revision === board.revision ? run : undefined
  const mask = progressMask(board, current?.marks, current?.answers)
  const done = doneCount(mask)
  const total = board.rows * board.cols
  return (
    <Link
      to={bingoPath(board.id)}
      className="group flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] p-3 text-left transition-colors hover:border-[var(--border)]"
    >
      <BoardPreview
        rows={board.rows}
        cols={board.cols}
        cells={board.cells}
        freeCenter={board.freeCenter}
        kind={board.kind}
        mask={mask}
        answers={current?.answers}
      />
      <div className="min-w-0">
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          <KindTag kind={board.kind} />
          <OfficialBadge />
        </div>
        <p className="truncate text-sm font-semibold text-[var(--text)] transition-colors group-hover:text-nonsprimary">
          {board.title}
        </p>
        {current && (
          <p className="mt-1 text-[11px] tabular-nums text-[var(--text-muted)]">
            {board.kind === 'prompt'
              ? t('bingoFilledCount', { count: done, total })
              : t('bingoProgress', { count: done, total })}
          </p>
        )}
      </div>
    </Link>
  )
}
