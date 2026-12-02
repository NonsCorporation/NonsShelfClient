import { authedFetch } from '../lib/api'
import type { MediaType, Recommendations, RecommendationItem } from '../types'

// Client for nons-library-server's recommendation endpoints:
//   - GET /api/media/:id/recommendations        ("you might also like" — AI + WALRUS System)
//   - GET /api/recommendations/for-you          (WALRUS personalized rail with tunable knobs)
//   - GET /api/recommendations/explain/:r/:item (WALRUS scoring explanation)

export type WalrusKnob = {
  id: string
  kind?: string
  label: string
  low?: string
  high?: string
  group?: string
  help?: string
  min: number
  max: number
  default: number
}

export type WalrusPreset = {
  id: string
  knobs: Record<string, number>
}

export type WalrusForYouItem = RecommendationItem & {
  score?: number
}

export type WalrusForYouResponse = {
  enabled: boolean
  rec_id?: string
  items: WalrusForYouItem[]
  knobs?: WalrusKnob[]
  presets?: WalrusPreset[]
  applied_knobs?: Record<string, number>
}

export type MediaRecommendations = Recommendations & {
  system_rec_id?: string
  system_knobs?: WalrusKnob[]
  system_applied_knobs?: Record<string, number>
}

/** This work's recommendations (by numeric id or uuid). Degrades to empty
 *  lists on any failure — the panel just renders nothing rather than erroring
 *  the page. */
async function getRecommendations(
  mediaId: string,
  opts?: { knobs?: Record<string, number>; locale?: string },
): Promise<MediaRecommendations> {
  const params = new URLSearchParams()
  if (opts?.locale) params.set('locale', opts.locale)
  if (opts?.knobs) {
    for (const [k, v] of Object.entries(opts.knobs)) {
      if (Number.isFinite(v)) params.set(`knob.${k}`, String(v))
    }
  }
  const qs = params.toString()
  const res = await authedFetch(`/api/media/${mediaId}/recommendations${qs ? `?${qs}` : ''}`)
  if (!res.ok) return { ai: [], system: [] }
  const data = (await res.json()) as MediaRecommendations
  return { ...data, ai: data.ai ?? [], system: data.system ?? [] }
}

async function getForYou(opts?: {
  limit?: number
  type?: '' | MediaType
  preset?: string
  knobs?: Record<string, number>
  locale?: string
}): Promise<WalrusForYouResponse> {
  const params = new URLSearchParams()
  if (opts?.limit) params.set('limit', String(opts.limit))
  if (opts?.type) params.set('type', opts.type)
  if (opts?.preset) params.set('preset', opts.preset)
  if (opts?.locale) params.set('locale', opts.locale)
  if (opts?.knobs) {
    for (const [k, v] of Object.entries(opts.knobs)) {
      if (Number.isFinite(v)) params.set(`knob.${k}`, String(v))
    }
  }
  const qs = params.toString()
  const res = await authedFetch(`/api/recommendations/for-you${qs ? `?${qs}` : ''}`)
  if (!res.ok) return { enabled: false, items: [] }
  const data = (await res.json()) as WalrusForYouResponse
  return { ...data, items: data.items ?? [] }
}

async function explain(recId: string, itemId: string | number): Promise<Record<string, unknown> | null> {
  const res = await authedFetch(
    `/api/recommendations/explain/${encodeURIComponent(recId)}/${encodeURIComponent(String(itemId))}`,
  )
  if (!res.ok) return null
  return (await res.json()) as Record<string, unknown>
}

export const recommendationService = {
  getRecommendations,
  getForYou,
  explain,
}
