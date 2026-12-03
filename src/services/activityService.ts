import { isHorizon } from '../lib/horizon'
import { authedFetch, PLATFORM_API_URL } from '../lib/api'
import type { MediaType } from '../types'
import type { BingoCell, BingoKind } from '../lib/bingo'
import { fromWireCell, type WireCell } from './bingoService'

export type ActivityType = 'rated' | 'finished' | 'started' | 'added' | 'reviewed' | 'progress' | 'dnf' | 'challenge_joined' | 'bingo_finished' | 'post'

export type PostMention = {
  id: number
  uuid?: string
  type: MediaType
  title: string
  author?: string
  makerUuid?: string
  year?: number
  coverUrl?: string
}

// Drives the "<Name> liked/reposted/commented on this" banner shown atop a
// post, above its own author row — surfaced when the actor is one of the
// viewer's friends who reacted to that (someone else's) post, so the reaction
// itself becomes visible in the feed, not just on the reacted-to post's own
// page. 'repost' has no backend equivalent yet (kept for forward-compat).
export type UserReactionPayload = {
  type: 'like' | 'repost' | 'comment'
  actorId: number
  actorName: string
  actorAvatarUrl?: string
  /** For linking to the actor's profile via userPath(); falls back to handle when unset. */
  actorUuid?: string
  actorHandle?: string
}

export type Activity = {
  id: string
  /** The stored feed post's id — what comments attach to and deletion targets. */
  postId: number
  /** The post's public id, for shareable ?post= links. */
  postUuid?: string
  /** The subject's nons user id — who performed the action (the comment target). */
  userId: number
  user: { name: string; handle: string; color: string; uuid?: string; avatarUrl?: string; role?: string; horizon?: boolean }
  type: ActivityType
  mediaId: number
  mediaUuid?: string
  mediaTitle: string
  mediaType: MediaType
  mediaAuthor?: string
  /** Public uuid of the primary author/director, for linking to /p/<uuid>. */
  makerUuid?: string
  mediaYear?: number
  mediaDescription?: string
  coverUrl?: string
  /** Rating out of 10, when the activity carries one. */
  rating?: number
  /** Short review snippet for `reviewed` activities. */
  text?: string
  /** `progress` activities: how far through (percent and/or page). */
  progressPct?: number
  page?: number
  /** `progress` activities: the page total the progress was measured against
   *  (the reader's correction, else their edition, else the work). 0/undefined
   *  when unknown. */
  totalPages?: number
  /** True when `totalPages` is the reader's own page-count correction rather
   *  than the catalog's — shown as user-set (dotted underline). */
  pagesCustom?: boolean
  /** Relative time, e.g. "2h", "1d". */
  timeAgo: string
  /** Absolute event time, Unix seconds — used for date grouping. */
  at: number
  /** Who reacted to this post and how, for the banner above the author row. */
  userReactionPayload?: UserReactionPayload
  /** Set for `challenge_joined` events (no media): the joined challenge, so the
   *  feed can render a challenge card and link to it. */
  challenge?: {
    uuid: string
    title: string
    official: boolean
    period: '' | 'yearly' | 'monthly'
    year: number
    /** The subject's numeric goal (their personal goal, else the shared target);
     *  undefined when the challenge has no fixed number. */
    goal?: number
    /** What the goal is counted in ('book' | 'film' | 'series'), for the label. */
    mediaType?: MediaType
  }
  /** Set for `bingo_finished` events (no media): the finished run, so the feed
   *  can render a bingo card linking to /bingo/<board>/<user>/<run>. */
  bingo?: BingoFeedRun
  /** Set for standalone `post` events: catalog works linked inside the post body,
   *  hydrated server-side in mention order. */
  mentions?: PostMention[]
  /** True when published as an official SomeShelf post (admin-only). */
  official?: boolean
}

/** A finished bingo run, ready for the feed card. */
export type BingoFeedRun = {
  boardId: string
  kind: BingoKind
  title: string
  rows: number
  cols: number
  freeCenter: boolean
  /** Curated by the site: its share image carries no name. */
  official?: boolean
  runId: string
  /** Unix seconds the run was finished at. */
  finishedAt?: number
  done: number
  total: number
  lines: number
  /** Done squares, row-major (free centre included). */
  mask: boolean[]
  /** The squares and (prompt boards) the player's picks — only for boards of up
   *  to 12×12; bigger boards are drawn from `mask` alone. */
  cells?: (BingoCell | null)[]
  answers?: (BingoCell | null)[]
}

// Wire shape of a 'bingo_run' subject (server bingo_service.FeedRun).
type WireBingoFeedRun = {
  board: { id: string; kind: BingoKind; title: string; rows: number; cols: number; free_center?: boolean; official?: boolean }
  run_id: string
  finished_at?: number
  done: number
  total: number
  lines: number
  mask?: string
  cells?: (WireCell | null)[]
  answers?: (WireCell | null)[]
}

function toBingoFeedRun(w: WireBingoFeedRun): BingoFeedRun {
  return {
    boardId: w.board.id,
    kind: w.board.kind,
    title: w.board.title,
    rows: w.board.rows,
    cols: w.board.cols,
    freeCenter: !!w.board.free_center,
    ...(w.board.official ? { official: true } : {}),
    runId: w.run_id,
    ...(w.finished_at ? { finishedAt: w.finished_at } : {}),
    done: w.done,
    total: w.total,
    lines: w.lines,
    mask: Array.from(w.mask ?? '', (ch) => ch === '1'),
    cells: w.cells?.map(fromWireCell),
    answers: w.answers?.map(fromWireCell),
  }
}

// ── Wire types ──────────────────────────────────────────────────────────────

// nons-library-server GET /api/friendships/friends — username/name belong to the
// *other* user; which side is the friend depends on who requested.
type Friendship = {
  requester_id: number
  addressee_id: number
  status: string
  uuid: string // the *other* user's public id, for /u/<uuid> links
  username: string
  name: string
  avatar_url?: string // may be a nons-relative path (/img/avatars/…)
  role?: string // "writer" (librarian) or "admin"
  horizon?: boolean // the other user has Horizon
}

/** Feed ordering: newest first, or ranked by relevance (server-side, WALRUS-backed). */
export type FeedSort = 'relevance' | 'chronological'

// nons-library-server GET /api/activity
type ActivityEvent = {
  user_id: number
  post_id: number
  post_uuid?: string
  type: ActivityType
  value?: number
  note?: string // reviewed: the review text
  progress_pct?: number // progress: 0..100
  page?: number // progress: current page (books)
  total_pages?: number // progress: page total the progress was measured against
  pages_custom?: boolean // progress: total_pages is the reader's own correction
  at: number // unix seconds
  user_role?: string // librarian role, when the server includes it
  media?: { id: number; uuid?: string; type: MediaType; title: string; author?: string; maker_uuid?: string; year?: number; description?: string; cover_url: string }
  // Set for challenge_joined events (no media): the full challenge row.
  challenge?: { uuid: string; title: string; official: boolean; period: string; start_date: number; media_type?: string }
  // The subject's goal on a challenge_joined event (personal goal, else shared
  // target); absent when the challenge has no fixed number.
  goal?: number
  // The subject user's chosen edition (when set) — overrides the work's cover/
  // title so the feed matches their library/reading list.
  edition_title?: string
  edition_cover?: string
  // Set when this event is a group member's like/comment on someone else's
  // post rather than that post's own author posting it.
  reaction?: { actor_id: number; type: 'like' | 'comment' }
  // Set for posts that live in another module (no media): subject_type names the
  // payload shape. 'bingo_run' → BingoFeedRun.
  subject_type?: string
  subject?: unknown
  // Set for standalone rich-text posts: mentioned catalog works linked in `note`.
  mentions?: { id: number; uuid?: string; type: MediaType; title: string; author?: string; director?: string; maker_uuid?: string; year?: number; cover_url?: string }[]
  // Populated on single-post reads (GET /api/activity/post/:id).
  author?: { id: number; uuid?: string; username: string; name: string; avatar_url?: string; role?: string; horizon?: boolean }
  // True when published as an official SomeShelf post.
  official?: boolean
}

// Which wire events this client can render: media posts, challenge posts,
// standalone rich-text posts, and the subject types it knows. Anything else is
// skipped instead of rendered half-empty.
const renderable = (e: ActivityEvent) =>
  !!(e.media || e.challenge || (e.subject_type === 'bingo_run' && e.subject) || (e.type === 'post' && e.note))

// The current user, so their own activity (shelf state changes, ratings) shows
// in the feed alongside friends'.
export type FeedSelf = { id: number; name: string; handle: string; uuid?: string; avatar?: string; role?: string; horizon?: boolean }

/** Absolutize a nons-relative avatar path so it loads from any origin. */
function nonsAvatar(url?: string): string | undefined {
  if (!url) return undefined
  return url.startsWith('/') ? `${PLATFORM_API_URL}${url}` : url
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const PALETTE = ['#6768ab', '#c2557a', '#3e8e7e', '#b8843b', '#5b6cc0', '#8a5bc0', '#c05b5b', '#3e8ec0']

/** Deterministic avatar colour per handle, so friends keep their colour. */
export function colorFor(handle: string): string {
  let h = 0
  for (let i = 0; i < handle.length; i++) h = (h * 31 + handle.charCodeAt(i)) | 0
  return PALETTE[Math.abs(h) % PALETTE.length]
}

/** Fetch the caller's friends from the library backend and return a map of
 *  library-user-id → display info. Includes the caller themselves so their
 *  own entries appear alongside friends'. */
export async function getFriendUsers(me: FeedSelf): Promise<Map<number, Activity['user']>> {
  let friendships: Friendship[] = []
  try {
    const res = await authedFetch('/api/friendships/friends?limit=50')
    if (res.ok) friendships = (await res.json()).friendships ?? []
  } catch {
    /* backend unreachable — fall back to just the caller */
  }
  const friends = new Map<number, Activity['user']>()
  friends.set(me.id, { name: me.name, handle: me.handle, color: colorFor(me.handle), uuid: me.uuid, avatarUrl: nonsAvatar(me.avatar), role: me.role, horizon: me.horizon })
  for (const f of friendships) {
    const friendId = f.requester_id === me.id ? f.addressee_id : f.requester_id
    friends.set(friendId, {
      name: f.name || f.username,
      handle: f.username,
      color: colorFor(f.username),
      uuid: f.uuid || undefined,
      avatarUrl: nonsAvatar(f.avatar_url),
      role: f.role || undefined,
      horizon: isHorizon(f.horizon),
    })
  }
  return friends
}

function timeAgo(at: number): string {
  const s = Math.max(1, Math.floor(Date.now() / 1000 - at))
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`
  return `${Math.floor(s / (7 * 86400))}w`
}

// Resolves a wire reaction's actor against the friends map (which also
// includes the viewer themselves — see getFriendUsers) into a display-ready
// UserReactionPayload. undefined when there's no reaction, or the actor can't
// be resolved (e.g. getUserActivity's single-user queries, which pass no map).
function toReactionPayload(e: ActivityEvent, friends?: Map<number, Activity['user']>): UserReactionPayload | undefined {
  if (!e.reaction) return undefined
  const actor = friends?.get(e.reaction.actor_id)
  if (!actor) return undefined
  return {
    type: e.reaction.type,
    actorId: e.reaction.actor_id,
    actorName: actor.name,
    actorAvatarUrl: actor.avatarUrl,
    actorUuid: actor.uuid,
    actorHandle: actor.handle,
  }
}

// Map a wire event to an Activity, branching on whether it's a media event or a
// non-media challenge event (challenge_joined). Challenge events carry no media,
// so media fields get harmless placeholders and `challenge` is populated
// instead; the feed renders those with a dedicated card.
function toActivity(e: ActivityEvent, user: Activity['user'], friends?: Map<number, Activity['user']>): Activity {
  const effectiveUser = e.official
    ? { name: 'SomeShelf', handle: '', color: '#6768ab' }
    : user
  const base = {
    // Reaction events reuse the same postId as the post they reacted to, so
    // they need a distinct client id to avoid colliding as a React list key
    // when both appear on the same feed page.
    id: e.reaction ? `r-${e.post_id}-${e.reaction.actor_id}-${e.reaction.type}` : `p-${e.post_id}`,
    postId: e.post_id,
    postUuid: e.post_uuid || undefined,
    userId: e.user_id,
    user: effectiveUser,
    type: e.type,
    timeAgo: timeAgo(e.at),
    at: e.at,
    userReactionPayload: toReactionPayload(e, friends),
    ...(e.official ? { official: true } : {}),
  }
  if (e.type === 'post') {
    return {
      ...base,
      mediaId: 0,
      mediaTitle: '',
      mediaType: 'book',
      text: e.note || '',
      mentions: (e.mentions ?? []).map((m) => ({
        id: m.id,
        uuid: m.uuid || undefined,
        type: m.type,
        title: m.title,
        author: m.author || m.director || undefined,
        makerUuid: m.maker_uuid || undefined,
        year: m.year || undefined,
        coverUrl: m.cover_url || undefined,
      })),
    }
  }
  if (e.subject_type === 'bingo_run' && e.subject) {
    const run = toBingoFeedRun(e.subject as WireBingoFeedRun)
    return { ...base, mediaId: 0, mediaTitle: run.title, mediaType: 'book', bingo: run }
  }
  if (e.type === 'challenge_joined' && e.challenge) {
    return {
      ...base,
      mediaId: 0,
      mediaTitle: e.challenge.title,
      mediaType: 'book',
      challenge: {
        uuid: e.challenge.uuid,
        title: e.challenge.title,
        official: e.challenge.official,
        period: (e.challenge.period as '' | 'yearly' | 'monthly') || '',
        year: new Date(e.challenge.start_date * 1000).getUTCFullYear(),
        goal: e.goal || undefined,
        mediaType: (e.challenge.media_type as MediaType) || undefined,
      },
    }
  }
  return {
    ...base,
    mediaId: e.media!.id,
    mediaUuid: e.media!.uuid || undefined,
    mediaTitle: e.edition_title || e.media!.title,
    mediaType: e.media!.type,
    mediaAuthor: e.media!.author || undefined,
    makerUuid: e.media!.maker_uuid || undefined,
    mediaYear: e.media!.year || undefined,
    mediaDescription: e.media!.description || undefined,
    coverUrl: e.edition_cover || e.media!.cover_url || undefined,
    rating: e.value || undefined,
    text: e.note || undefined,
    progressPct: e.progress_pct || undefined,
    page: e.page || undefined,
    totalPages: e.total_pages || undefined,
    pagesCustom: e.pages_custom || undefined,
  }
}

// One page of friends-activity plus the total event count, for pagination.
export type ActivityPage = { items: Activity[]; total: number }

export interface IActivityService {
  /** One page of library activity of the user + their nons friends, newest
   *  first. `page` is zero-based. */
  getFriendsActivity(me: FeedSelf, page?: number, perPage?: number, order?: FeedSort): Promise<ActivityPage>
  /** Publish a standalone rich-text post to the caller's feed. */
  createPost(body: string, official?: boolean): Promise<boolean>
}

class ApiActivityService implements IActivityService {
  async createPost(body: string, official?: boolean): Promise<boolean> {
    const res = await authedFetch('/api/activity/post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(official ? { body, official: true } : { body }),
    })
    return res.ok
  }

  async getFriendsActivity(me: FeedSelf, page = 0, perPage = 20, order: FeedSort = 'chronological'): Promise<ActivityPage> {
    const friends = await getFriendUsers(me)

    const ids = [...friends.keys()].join(',')
    const params = new URLSearchParams({ user_ids: ids, limit: String(perPage), offset: String(page * perPage) })
    if (order === 'relevance') params.set('sort', 'relevance')
    const res = await authedFetch(`/api/activity?${params}`)
    if (!res.ok) return { items: [], total: 0 }
    const body = await res.json()
    const events: ActivityEvent[] = body.items ?? []

    const officialUser: Activity['user'] = { name: 'SomeShelf', handle: '', color: '#6768ab' }
    const items = events
      .filter((e) => renderable(e) && (e.official || friends.has(e.user_id)))
      .map((e) => {
        const baseUser = e.official ? officialUser : friends.get(e.user_id)!
        return toActivity(e, { ...baseUser, ...(e.user_role && !e.official ? { role: e.user_role } : {}) }, friends)
      })

    return { items, total: body.total ?? items.length }
  }
}

export const activityService: IActivityService = new ApiActivityService()

/** Fetch one page of a single user's public activity posts. own_only=1 tells
 *  the server to exclude "liked"/"commented" echo events — this profile
 *  timeline shows what this person actually posted, not what they reacted to
 *  (which has no viewer-relative context to render correctly here anyway). */
/**
 * One page of a player's finished bingos, newest first (`user` = uuid or
 * username). Lets the profile show a few and page through the rest on demand.
 */
export async function getUserFinishedBingos(user: string, limit: number, offset = 0): Promise<{ items: BingoFeedRun[]; total: number }> {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  const res = await authedFetch(`/api/bingo/users/${encodeURIComponent(user)}/finished?${params}`)
  if (!res.ok) return { items: [], total: 0 }
  const body = (await res.json()) as { items?: WireBingoFeedRun[]; total?: number }
  return { items: (body.items ?? []).map(toBingoFeedRun), total: body.total ?? 0 }
}

/** "3d", "2w" … for a Unix-seconds timestamp. */
export const shortTimeAgo = (at: number): string => timeAgo(at)

export async function getUserActivity(
  userId: number,
  userInfo: Activity['user'],
  page = 0,
  perPage = 10,
): Promise<ActivityPage> {
  const params = new URLSearchParams({ user_ids: String(userId), limit: String(perPage), offset: String(page * perPage), own_only: '1' })
  const res = await authedFetch(`/api/activity?${params}`)
  if (!res.ok) return { items: [], total: 0 }
  const body = await res.json()
  const events: ActivityEvent[] = body.items ?? []
  return {
    items: events
      .filter(renderable)
      .map((e) => toActivity(e, { ...userInfo, ...(e.user_role ? { role: e.user_role } : {}) })),
    total: body.total ?? 0,
  }
}

/** The "For you" feed: recent public activity from people outside the viewer's
 *  friends (the server drops the viewer and anyone whose activity setting hides
 *  it), newest first. `page` is zero-based. */
export async function getForYouActivity(me: FeedSelf, page = 0, perPage = 20, order: FeedSort = 'relevance'): Promise<ActivityPage> {
  const friends = await getFriendUsers(me)
  const params = new URLSearchParams({
    exclude: [...friends.keys()].join(','),
    limit: String(perPage),
    offset: String(page * perPage),
  })
  if (order === 'relevance') params.set('sort', 'relevance')
  const res = await authedFetch(`/api/activity/for-you?${params}`)
  if (!res.ok) return { items: [], total: 0 }
  const body = await res.json()
  const events: ActivityEvent[] = body.items ?? []
  const items = events.filter(renderable).map((e) => {
    const handle = e.author?.username || ''
    const user: Activity['user'] = e.official
      ? { name: 'SomeShelf', handle: '', color: '#6768ab' }
      : {
          name: e.author?.name || handle || 'User',
          handle,
          color: colorFor(handle || String(e.user_id)),
          uuid: e.author?.uuid || undefined,
          avatarUrl: nonsAvatar(e.author?.avatar_url),
          role: e.author?.role || e.user_role || undefined,
          horizon: isHorizon(e.author?.horizon),
        }
    return toActivity(e, user, friends)
  })
  return { items, total: body.total ?? items.length }
}

/** Fetch a single feed post by its public UUID (or numeric id) for /post/<uuid>. */
export async function getPost(uuidOrId: string): Promise<Activity | null> {
  const res = await authedFetch(`/api/activity/post/${encodeURIComponent(uuidOrId)}`)
  if (!res.ok) return null
  const body = (await res.json()) as { post?: ActivityEvent }
  const e = body.post
  if (!e || !renderable(e)) return null
  const handle = e.author?.username || ''
  const user: Activity['user'] = e.official
    ? { name: 'SomeShelf', handle: '', color: '#6768ab' }
    : {
        name: e.author?.name || handle || 'User',
        handle,
        color: colorFor(handle || String(e.user_id)),
        uuid: e.author?.uuid || undefined,
        avatarUrl: nonsAvatar(e.author?.avatar_url),
        role: e.author?.role || e.user_role || undefined,
        horizon: isHorizon(e.author?.horizon),
      }
  return toActivity(e, user)
}

/** Fetch official standalone posts published on behalf of SomeShelf, for /official. */
export async function getOfficialPosts(limit = 20): Promise<Activity[]> {
  const res = await authedFetch(`/api/activity/official?limit=${limit}`)
  if (!res.ok) return []
  const body = (await res.json()) as { items?: ActivityEvent[] }
  const officialUser: Activity['user'] = { name: 'SomeShelf', handle: '', color: '#6768ab' }
  return (body.items ?? []).filter(renderable).map((e) => toActivity(e, officialUser))
}

/** Update an existing standalone post's body (and official flag for admins). */
export async function updatePost(
  postIdOrUuid: string | number,
  body: string,
  official?: boolean,
): Promise<Activity | null> {
  const res = await authedFetch(`/api/activity/post/${encodeURIComponent(String(postIdOrUuid))}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(official !== undefined ? { body, official } : { body }),
  })
  if (!res.ok) return null
  const data = (await res.json()) as { post?: ActivityEvent }
  const e = data.post
  if (!e || !renderable(e)) return null
  const handle = e.author?.username || ''
  const user: Activity['user'] = e.official
    ? { name: 'SomeShelf', handle: '', color: '#6768ab' }
    : {
        name: e.author?.name || handle || 'User',
        handle,
        color: colorFor(handle || String(e.user_id)),
        uuid: e.author?.uuid || undefined,
        avatarUrl: nonsAvatar(e.author?.avatar_url),
        role: e.author?.role || e.user_role || undefined,
        horizon: isHorizon(e.author?.horizon),
      }
  return toActivity(e, user)
}
