'use client'

import { useEffect, useMemo, useState } from 'react'
import { Link } from '@/lib/router'
import { IoAddCircleOutline, IoArrowUndoOutline, IoCheckmarkOutline, IoChevronDown, IoCloseOutline, IoSearchOutline } from 'react-icons/io5'
import DropdownMenu from '@/components/ui/DropdownMenu'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { userPath } from '@/lib/paths'
import { isHorizon } from '@/lib/horizon'
import UserBadges from '@/components/badges/UserBadges'
import {
  getComments, addComment, getReviewComments, addReviewComment, deleteComment,
  type FeedComment,
} from '@/services/commentService'
import BoringAvatar from '@/components/ui/BoringAvatar'
import CommentMenu from '@/components/feed/CommentMenu'
import UserHoverCard from '@/components/ui/UserHoverCard'
import UsernameCommentHover from '@/components/ui/UsernameCommentHover'

// Stop indenting past this depth so deep reply chains don't march off-screen.
// 3 → top-level plus two nested indents = three visual levels; deeper replies
// keep threading but render flush at the third level.
const MAX_DEPTH = 3

function timeAgo(at: number): string {
  const s = Math.max(1, Math.floor(Date.now() / 1000 - at))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`
  return `${Math.floor(s / (7 * 86400))}w`
}

type PostFn = (body: string, parentId?: number) => Promise<void>

type Sort = 'activity' | 'newest' | 'oldest'
const SORTS: { key: Sort; label: string }[] = [
  { key: 'activity', label: 'commentSortActivity' },
  { key: 'newest', label: 'commentSortNewest' },
  { key: 'oldest', label: 'commentSortOldest' },
]
// The reader's choice, kept for the next thread they open.
const SORT_KEY = 'commentSort'
const savedSort = (): Sort => {
  const v = typeof window === 'undefined' ? null : localStorage.getItem(SORT_KEY)
  return v === 'activity' || v === 'newest' ? v : 'oldest'
}

// Threaded comments on one item (nons-style: avatar, byline, reply, nested
// replies). The item is either a feed post (postId) or a media-page review
// (reviewId) — the two are separate threads server-side. The flat list from the
// API is turned into a tree by parent_id.
type Props = { postId: number; reviewId?: undefined; onCountChange?: (n: number) => void }
  | { reviewId: number; postId?: undefined; onCountChange?: (n: number) => void }

export default function CommentThread({ postId, reviewId, onCountChange }: Props) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const isReview = reviewId != null
  const id = isReview ? reviewId! : postId!
  const [comments, setComments] = useState<FeedComment[]>([])
  const [loading, setLoading] = useState(true)
  const [body, setBody] = useState('')
  const [posting, setPosting] = useState(false)
  const [replyTo, setReplyTo] = useState<number | null>(null)
  const [sort, setSort] = useState<Sort>(savedSort)
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()

  useEffect(() => {
    // The thread is mounted for one fixed target, so loading starts true (above)
    // and we just resolve it here — no synchronous setState in the effect body.
    let cancelled = false
    const load = isReview ? getReviewComments(id) : getComments(id)
    load.then((rows) => {
      if (cancelled) return
      setComments(rows)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isReview])

  // Report the comment count to the parent from an effect, never from inside a
  // setState updater (that runs during render and would setState the parent
  // mid-render). Holds until the first load completes so the card's count
  // doesn't flicker through 0.
  useEffect(() => {
    if (!loading) onCountChange?.(comments.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comments.length, loading])

  const childrenOf = useMemo(() => {
    // Searching keeps each match and the comments it answers, so it reads in context.
    let shown = comments
    if (needle) {
      const all = new Map(comments.map((c) => [c.id, c]))
      const keep = new Set<number>()
      for (const c of comments) {
        if (![c.body, c.author.name, c.author.username].some((s) => s.toLowerCase().includes(needle))) continue
        for (let at: FeedComment | undefined = c; at && !keep.has(at.id); at = at.parent_id != null ? all.get(at.parent_id) : undefined) keep.add(at.id)
      }
      shown = comments.filter((c) => keep.has(c.id))
    }
    const map = new Map<number | null, FeedComment[]>()
    for (const c of shown) {
      const arr = map.get(c.parent_id) ?? []
      arr.push(c)
      map.set(c.parent_id, arr)
    }
    // Every level follows the chosen order. "Recent activity" goes by the newest
    // comment anywhere under each one, so a freshly answered thread comes first.
    const latest = new Map<number, number>()
    const latestOf = (c: FeedComment): number => {
      let at = latest.get(c.id)
      if (at === undefined) {
        at = Math.max(c.created_at, ...(map.get(c.id) ?? []).map(latestOf))
        latest.set(c.id, at)
      }
      return at
    }
    for (const arr of map.values()) {
      arr.sort((a, b) =>
        sort === 'oldest'
          ? a.created_at - b.created_at || a.id - b.id
          : sort === 'newest'
            ? b.created_at - a.created_at || b.id - a.id
            : latestOf(b) - latestOf(a) || b.id - a.id,
      )
    }
    return map
  }, [comments, sort, needle])

  // So a reply can show "@parent-author" derived from the tree, without that
  // mention ever being baked into the stored comment body.
  const byId = useMemo(() => new Map(comments.map((c) => [c.id, c])), [comments])

  const post: PostFn = async (text, parentId) => {
    const trimmed = text.trim()
    if (!trimmed) return
    setPosting(true)
    try {
      const created = isReview
        ? await addReviewComment(id, trimmed, parentId)
        : await addComment(id, trimmed, parentId)
      setComments((prev) => [...prev, created])
      if (parentId) setReplyTo(null)
      else setBody('')
    } finally {
      setPosting(false)
    }
  }

  const remove = async (id: number) => {
    // Drop the comment and every reply nested beneath it (mirrors the server).
    const toRemove = new Set<number>([id])
    for (let changed = true; changed; ) {
      changed = false
      for (const c of comments) {
        if (c.parent_id != null && toRemove.has(c.parent_id) && !toRemove.has(c.id)) {
          toRemove.add(c.id)
          changed = true
        }
      }
    }
    await deleteComment(id)
    setComments((prev) => prev.filter((c) => !toRemove.has(c.id)))
  }

  const topLevel = childrenOf.get(null) ?? []

  return (
    <div className="mt-3 flex flex-col gap-3">
      {loading ? (
        <p className="text-xs text-[var(--text-muted)]">{t('loading')}</p>
      ) : comments.length > 0 ? (
        <div className="flex flex-col gap-3">
          {comments.length > 1 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                <span>{t('commentSortBy')}</span>
                <DropdownMenu
                  align="left"
                  buttonClassName="flex items-center gap-1 rounded-full px-2 py-1.5 font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
                  trigger={
                    <>
                      {t(SORTS.find((s) => s.key === sort)!.label)}
                      <IoChevronDown aria-hidden className="h-3 w-3" />
                    </>
                  }
                  items={SORTS.map((s) => ({
                    label: t(s.label),
                    // An unchosen row keeps the tick's room, so the labels line up.
                    icon: <IoCheckmarkOutline className={`h-4 w-4 ${sort === s.key ? 'text-[var(--text)]' : 'invisible'}`} />,
                    onClick: () => { setSort(s.key); localStorage.setItem(SORT_KEY, s.key) },
                  }))}
                />
              </div>
              <label className="flex h-8 w-56 max-w-full items-center gap-2 rounded-full border border-[var(--border)] px-3 text-[var(--text-muted)] focus-within:border-[var(--border-strong)]">
                <IoSearchOutline aria-hidden className="h-3.5 w-3.5 flex-shrink-0" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') setQuery('') }}
                  placeholder={t('commentSearch')}
                  aria-label={t('commentSearch')}
                  className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text)] outline-none! placeholder:text-[var(--text-muted)]"
                />
              </label>
            </div>
          )}
          {topLevel.length === 0 && <p className="text-xs text-[var(--text-muted)]">{t('commentNoMatch')}</p>}
          {topLevel.map((c) => (
            <CommentNode
              key={c.id}
              comment={c}
              childrenOf={childrenOf}
              byId={byId}
              depth={0}
              replyTo={replyTo}
              setReplyTo={setReplyTo}
              onReply={post}
              onDelete={remove}
              posting={posting}
              meId={user?.id}
              searching={!!needle}
            />
          ))}
        </div>
      ) : null}

      {/* New top-level comment */}
      {user && (
        <div className="flex items-start gap-2.5">
          <Avatar id={user.id} name={user.name || user.username} username={user.username} avatar={user.avatar_url} small />
          <div className="min-w-0 flex-1">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={t('writeComment')}
              rows={2}
              className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--input)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
            />
            {body.trim() && (
              <div className="mt-1.5 flex justify-end gap-2">
                <button onClick={() => setBody('')} className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]">
                  {t('cancel')}
                </button>
                <button
                  onClick={() => post(body)}
                  disabled={posting}
                  className="rounded-lg bg-nonsprimary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-nonsprimaryfocus disabled:opacity-50"
                >
                  {t('post')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Avatar({ id, name, username, avatar, small }: { id: number; name: string; username: string; avatar?: string; small?: boolean }) {
  const px = small ? 28 : 32
  return (
    <Link
      to={userPath(username)}
      className="inline-block flex-shrink-0 overflow-hidden rounded-full"
      style={{ width: px, height: px }}
      title={name}
    >
      {avatar
        ? <img src={avatar} alt={name} className="h-full w-full object-cover" />
        : <BoringAvatar size={px} name={`user-${id}`} />}
    </Link>
  )
}

function CommentNode({
  comment,
  childrenOf,
  byId,
  depth,
  replyTo,
  setReplyTo,
  onReply,
  onDelete,
  posting,
  meId,
  searching,
}: {
  comment: FeedComment
  childrenOf: Map<number | null, FeedComment[]>
  byId: Map<number, FeedComment>
  depth: number
  replyTo: number | null
  setReplyTo: (id: number | null) => void
  onReply: PostFn
  onDelete: (id: number) => void
  posting: boolean
  meId?: number
  searching: boolean
}) {
  const { t } = useLanguage()
  const [replyBody, setReplyBody] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const replies = childrenOf.get(comment.id) ?? []
  const replying = replyTo === comment.id
  const isOwn = meId != null && comment.author.id === meId
  // Derived from the tree (parent_id → parent comment), not stored in the
  // body — so the mention always reflects the current username and never
  // has to be typed or stripped by the user.
  const replyingToComment = comment.parent_id != null ? byId.get(comment.parent_id) : undefined
  const replyingToUsername = replyingToComment?.author.username
  // Replies are always allowed, but indentation stops deepening past MAX_DEPTH
  // levels: a reply to an already-maxed comment renders flush at the same level
  // as its parent (so threads can't march off-screen). Indent the *replies*
  // container only while the child level is still within the cap.
  const childIndent = depth + 1 < MAX_DEPTH

  return (
    <div>
      <div className="flex items-start gap-2.5">
        <UserHoverCard username={comment.author.username}>
          <Avatar id={comment.author.id} name={comment.author.name} username={comment.author.username} avatar={comment.author.avatar_url} small />
        </UserHoverCard>
        <div className="min-w-0 flex-1">
          <div className="rounded-xl rounded-tl-[4px] bg-[var(--surface)] px-3 py-2">
          <div className="flex items-start justify-between gap-1">
            <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
              <UserHoverCard username={comment.author.username}>
                <Link to={userPath(comment.author.username)} className="font-semibold text-[var(--text)] hover:text-nonsprimary">
                  {comment.author.name}
                </Link>
              </UserHoverCard>
              <UserBadges horizon={isHorizon(comment.author.horizon)} size="sm" />
              <UserHoverCard username={comment.author.username}>
                <span className="text-[var(--text-muted)]">@{comment.author.username}</span>
              </UserHoverCard>
              <span className="text-[var(--text-muted)]">· {timeAgo(comment.created_at)}</span>
            </div>
            <CommentMenu
              body={comment.body}
              onReply={() => setReplyTo(replying ? null : comment.id)}
              onDelete={isOwn ? () => onDelete(comment.id) : undefined}
            />
          </div>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-5 text-[var(--text)]">
            {replyingToUsername && replyingToComment && (
              <UsernameCommentHover comment={replyingToComment}>
                <Link to={userPath(replyingToUsername)} className="mr-1 font-medium text-nonsprimary hover:underline">
                  @{replyingToUsername}
                </Link>
              </UsernameCommentHover>
            )}
            {comment.body}
          </p>
          </div>

          <div className="mt-1 flex items-center gap-3 px-1">
            <button
              onClick={() => setReplyTo(replying ? null : comment.id)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <IoArrowUndoOutline aria-hidden className="h-3.5 w-3.5" />
              {t('reply')}
            </button>
          </div>

          {replying && (
            <div className="mt-2 flex flex-col gap-1.5">
              {/* Discussion-style "replying to" header, so it's clear whose
                  comment this answers before you've typed anything. */}
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <span>{t('replyingTo')}</span>
                <span className="font-semibold text-nonsprimary">@{comment.author.username}</span>
                <button
                  onClick={() => { setReplyTo(null); setReplyBody('') }}
                  className="ml-0.5 inline-flex text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
                  aria-label={t('cancel')}
                >
                  <IoCloseOutline className="h-4 w-4" />
                </button>
              </div>
              <textarea
                autoFocus
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder={t('writeReply')}
                rows={2}
                className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--input)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => { setReplyTo(null); setReplyBody('') }}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  {t('cancel')}
                </button>
                <button
                  onClick={async () => { await onReply(replyBody, comment.id); setReplyBody(''); setCollapsed(false) }}
                  disabled={posting || !replyBody.trim()}
                  className="rounded-lg bg-nonsprimary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-nonsprimaryfocus disabled:opacity-50"
                >
                  {t('post')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Replies are a sibling of the comment row (not nested inside its avatar
          column) so indentation is controlled here and capped: within the depth
          limit they indent under a thread line; past it they render flush, at
          the same level as the comment they reply to. */}
      {replies.length > 0 && (collapsed && !searching ? (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-expanded={false}
          className="ml-9 mt-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          <IoAddCircleOutline aria-hidden className="h-3.5 w-3.5" />
          {t('commentShowReplies', { count: countReplies(comment.id, childrenOf) })}
        </button>
      ) : (
        <div className={`relative mt-3 flex flex-col gap-3 ${childIndent ? 'ml-3.5 pl-3' : ''}`}>
          {/* The thread line, as on Reddit: click it to fold the replies away.
              The button is wider than the line, so it's easy to hit. */}
          {childIndent && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-expanded
              aria-label={t('commentCollapse')}
              title={t('commentCollapse')}
              className="group/line absolute -left-2 bottom-0 top-0 w-4 cursor-pointer"
            >
              <span className="absolute bottom-0 left-2 top-0 w-px bg-[var(--border)] transition-colors group-hover/line:w-0.5 group-hover/line:bg-nonsprimary group-focus-visible/line:bg-nonsprimary" />
            </button>
          )}
          {replies.map((r) => (
            <CommentNode
              key={r.id}
              comment={r}
              childrenOf={childrenOf}
              byId={byId}
              depth={depth + 1}
              replyTo={replyTo}
              setReplyTo={setReplyTo}
              onReply={onReply}
              onDelete={onDelete}
              posting={posting}
              meId={meId}
              searching={searching}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

// Everything nested under a comment, for the "show replies" count.
function countReplies(id: number, childrenOf: Map<number | null, FeedComment[]>): number {
  return (childrenOf.get(id) ?? []).reduce((n, c) => n + 1 + countReplies(c.id, childrenOf), 0)
}
