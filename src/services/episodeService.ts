import { authedFetch } from '@/lib/api'

export type EpisodeDetail = {
  id: number
  uuid?: string
  media_id: number
  season: number
  number: number
  title: string
  overview?: string
  air_date?: string
  runtime_min?: number
  still_url?: string
  watched?: boolean
  watched_at?: number
}

export type EpisodeSeriesSummary = {
  id: number
  uuid?: string
  title: string
  cover_url?: string
  year?: number
}

export type EpisodeDetailResponse = {
  episode: EpisodeDetail
  series?: EpisodeSeriesSummary
}

export async function getEpisodeByUuid(uuidOrId: string): Promise<EpisodeDetailResponse | null> {
  const res = await authedFetch(`/api/episodes/${encodeURIComponent(uuidOrId)}`)
  if (!res.ok) return null
  const body = (await res.json()) as EpisodeDetailResponse
  return body.episode ? body : null
}

export async function getEpisodeByNumber(
  mediaKey: string | number,
  season: number,
  number: number,
): Promise<EpisodeDetailResponse | null> {
  const res = await authedFetch(
    `/api/media/${encodeURIComponent(String(mediaKey))}/episodes/${season}/${number}`,
  )
  if (!res.ok) return null
  const body = (await res.json()) as EpisodeDetailResponse
  return body.episode ? body : null
}
