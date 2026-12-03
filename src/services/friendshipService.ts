import { authedFetch, PLATFORM_API_URL } from '../lib/api'

export type FriendshipState = 'none' | 'pending' | 'accepted' | 'rejected'

export type FriendshipStatus = {
  status: FriendshipState
  /** Whether the current viewer is the one who sent the pending request
   *  (only meaningful when status === 'pending'). */
  isRequester: boolean
}

/** Friendship status between the signed-in viewer and `username`, from the
 *  library backend. Requests are mutual (request → accept/reject), independent
 *  of the one-directional follow relationship below. */
export async function getFriendshipStatus(username: string): Promise<FriendshipStatus> {
  try {
    const res = await authedFetch(`/api/friendships/status/${encodeURIComponent(username)}`)
    if (!res.ok) return { status: 'none', isRequester: false }
    const data = await res.json()
    return { status: data.status ?? 'none', isRequester: !!data.is_requester }
  } catch {
    return { status: 'none', isRequester: false }
  }
}

export async function sendFriendRequest(username: string): Promise<boolean> {
  const res = await authedFetch(`/api/friendships/request/${encodeURIComponent(username)}`, { method: 'POST' })
  return res.ok
}

export async function cancelFriendRequest(username: string): Promise<boolean> {
  const res = await authedFetch(`/api/friendships/cancel/${encodeURIComponent(username)}`, { method: 'DELETE' })
  return res.ok
}

export async function acceptFriendRequest(username: string): Promise<boolean> {
  const res = await authedFetch(`/api/friendships/accept/${encodeURIComponent(username)}`, { method: 'POST' })
  return res.ok
}

export async function rejectFriendRequest(username: string): Promise<boolean> {
  const res = await authedFetch(`/api/friendships/reject/${encodeURIComponent(username)}`, { method: 'POST' })
  return res.ok
}

export async function removeFriend(username: string): Promise<boolean> {
  const res = await authedFetch(`/api/friendships/remove/${encodeURIComponent(username)}`, { method: 'DELETE' })
  return res.ok
}

/** One-directional follow — independent of the friendship system above. */
export async function isFollowing(username: string): Promise<boolean> {
  try {
    const res = await authedFetch(`/api/follow/check/${encodeURIComponent(username)}`)
    if (!res.ok) return false
    const data = await res.json()
    return !!data.is_following
  } catch {
    return false
  }
}

export async function follow(username: string): Promise<boolean> {
  const res = await authedFetch(`/api/follow/${encodeURIComponent(username)}`, { method: 'POST' })
  return res.ok
}

export async function unfollow(username: string): Promise<boolean> {
  const res = await authedFetch(`/api/follow/${encodeURIComponent(username)}`, { method: 'DELETE' })
  return res.ok
}

export type FriendEntry = {
  username: string
  name: string
  avatarUrl?: string
  userId: number
}

export type FriendList = 'friends' | 'pending' | 'sent'

/** The caller's friends, incoming requests ('pending') or outgoing requests
 *  ('sent'). username/name/avatar always describe the *other* person. */
export async function listFriendships(kind: FriendList, meId: number): Promise<FriendEntry[]> {
  try {
    const res = await authedFetch(`/api/friendships/${kind}?limit=200`)
    if (!res.ok) return []
    const body = (await res.json()) as {
      friendships?: { requester_id: number; addressee_id: number; username?: string; name?: string; avatar_url?: string }[]
    }
    return (body.friendships ?? [])
      .filter((f) => f.username)
      .map((f) => ({
        username: f.username!,
        name: f.name || f.username!,
        // Avatars may be nons-relative paths (/img/avatars/…).
        avatarUrl: f.avatar_url?.startsWith('/') ? `${PLATFORM_API_URL}${f.avatar_url}` : f.avatar_url,
        userId: f.requester_id === meId ? f.addressee_id : f.requester_id,
      }))
  } catch {
    return []
  }
}
