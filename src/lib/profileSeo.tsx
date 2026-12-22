import 'server-only'
import type { Metadata } from 'next'
import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getPublicProfileCard, type PublicProfileCard } from './serverApi'

// SEO for public profile links (/u/<username>): the page <title>, description,
// OpenGraph/Twitter tags, JSON-LD, and the link-preview image — the in-app
// share card (ProfileShareModal) laid out horizontally: dark background with a
// brand glow, a large photo, name, @handle and short stats. Everything comes
// from the anonymous-safe profile card, so it never shows more than the owner's
// privacy settings allow.

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com').replace(/\/+$/, '')

export const PROFILE_IMAGE_SIZE = { width: 1200, height: 630 }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "12 books, 30 films and 4 series" — only the non-zero ones. */
export function statsSentence(card: PublicProfileCard): string {
  const s = card.stats
  if (!s) return ''
  const parts = [
    s.books ? plural(s.books, 'book', 'books') : '',
    s.movies ? plural(s.movies, 'film', 'films') : '',
    s.series ? `${s.series} series` : '',
  ].filter(Boolean)
  if (parts.length === 0) return ''
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

function describe(card: PublicProfileCard): string {
  const stats = statsSentence(card)
  const tail = stats ? `${stats} on SomeShelf.` : 'Books, films and series on SomeShelf.'
  return (card.bio ? `${card.bio} — ${tail}` : `${card.name} (@${card.username}) — ${tail}`).slice(0, 200)
}

export async function buildProfileMetadata(id: string): Promise<Metadata> {
  const card = await getPublicProfileCard(id)
  if (!card) return { title: 'Profile :: SomeShelf' }

  const title = `${card.name} (@${card.username}) :: SomeShelf`
  const description = describe(card)
  const url = `${SITE_URL}/u/${encodeURIComponent(card.username)}`
  // The preview image itself comes from the route's opengraph-image /
  // twitter-image files (Next wires those <meta> tags up automatically).
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'profile', title, description, url, siteName: 'SomeShelf', username: card.username },
    twitter: { card: 'summary_large_image', title, description },
  }
}

/** schema.org ProfilePage, serialized safely for a <script> tag. */
export function profileJsonLd(card: PublicProfileCard): string {
  const url = `${SITE_URL}/u/${encodeURIComponent(card.username)}`
  const data = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url,
    mainEntity: {
      '@type': 'Person',
      name: card.name,
      alternateName: `@${card.username}`,
      identifier: card.username,
      url,
      ...(card.avatar_url ? { image: card.avatar_url } : {}),
      ...(card.bio ? { description: card.bio } : {}),
    },
  }
  // Escape "<" so user-written text (a bio containing "</script>") can't end
  // the script tag early.
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

// ── the preview image ────────────────────────────────────────────────────────

// Two family names, used together as `fontFamily: ONEST_STACK`: the renderer
// keeps only one font per (family, weight), so the Cyrillic subset registered
// under the same name was never picked and Cyrillic fell back to a generic face.
export const ONEST_STACK = 'Onest, OnestCyrillic'
// Media cards also carry Arabic (pre-shaped by lib/ogText), in its own family.
export const ONEST_STACK_AR = `${ONEST_STACK}, NotoSansArabic`
const FONT_FILES: { name: string; file: string; weight: 400 | 700 }[] = [
  { name: 'Onest', file: 'onest-latin-400.woff', weight: 400 },
  { name: 'Onest', file: 'onest-latin-700.woff', weight: 700 },
  { name: 'OnestCyrillic', file: 'onest-cyrillic-400.woff', weight: 400 },
  { name: 'OnestCyrillic', file: 'onest-cyrillic-700.woff', weight: 700 },
]

// Onest (the site's font), Latin + Cyrillic: the image renderer's built-in font
// is Latin-only, so Russian names would otherwise come out as empty boxes.
const ARABIC_FONT_FILES: { name: string; file: string; weight: 400 | 700 }[] = [
  { name: 'NotoSansArabic', file: 'noto-sans-arabic-400.woff', weight: 400 },
  { name: 'NotoSansArabic', file: 'noto-sans-arabic-700.woff', weight: 700 },
]

export async function loadFonts({ arabic = false }: { arabic?: boolean } = {}) {
  const dir = join(process.cwd(), 'assets', 'fonts')
  const load = ({ name, file, weight }: { name: string; file: string; weight: 400 | 700 }) =>
    readFile(join(dir, file)).then((data) => ({ name, data, weight, style: 'normal' as const }))
  type Font = Awaited<ReturnType<typeof load>>
  const base = await Promise.all(FONT_FILES.map(load))
  // Arabic is optional: if those files are missing, Arabic text just isn't drawn.
  const extra: (Font | null)[] = arabic ? await Promise.all(ARABIC_FONT_FILES.map((f) => load(f).catch(() => null))) : []
  return [...base, ...extra.filter((f): f is Font => f !== null)]
}

/** The profile photo as a data URL, or null (missing, slow, or a format the
 *  image renderer can't draw — then the card shows initials instead). */
export async function avatarDataUrl(url?: string): Promise<string | null> {
  if (!url) return null
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 300 },
    })
    if (!res.ok) return null
    const type = (res.headers.get('content-type') || '').split(';')[0].trim()
    if (type !== 'image/png' && type !== 'image/jpeg') return null
    const bytes = Buffer.from(await res.arrayBuffer())
    if (bytes.length > 2 * 1024 * 1024) return null
    return `data:${type};base64,${bytes.toString('base64')}`
  } catch {
    return null
  }
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s)

// Same fixed dark palette as the in-app share card (ProfileShareModal), so a
// link preview and a shared story image look like the same product.
export const BG = '#000000'
export const INK = '#ffffff'
export const MUTED = '#9ca3af'
export const LINE = '#27272a'
export const PRIMARY = '#6768ab'
// The share card tints its glow with the photo's dominant colour (computed in
// the browser); here it uses the brand colour, which is that card's fallback.
export const GLOW = '103,104,171'

export function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="176 218 320 320" fill={INK}>
      <path d="M326.8 244.5C337 240.3 349 240.3 359.4 244L486.7 291C491.8 293 491.8 299.9 487 301.9L360 352C343.5 358.6 333.2 373 333.2 389V405L202.6 358.1C174.5 347.5 174.5 310.5 201.6 298.5Z" />
      <path d="M200.5 386.5L312 425.4C323.5 429 334 428.6 345 423.6L414.8 393.6C423 390.2 431.2 395.6 431.2 404.5V454C431.2 468.5 423 480 410.2 485.5L354.4 509.4C342 515.4 328.5 515.8 315.1 511.5L195.7 468.6C187 465.2 182 458 182 449.5V399C182 389.5 191 383.4 200.5 386.5Z" />
      <path d="M480.2 327.4L460 335.5C454 338 451.2 342.5 451.2 348.5V359C451.2 365.5 456 368.6 461.5 366.3L480 359.1C487 356.2 490.7 351.5 490.7 344.5V335C490.7 328.2 485.5 325.3 480.2 327.4Z" />
      <path d="M480.2 379.8L460 387.9C454 390.4 451.2 394.9 451.2 400.9V411.4C451.2 417.9 456 421 461.5 418.7L480 411.5C487 408.6 490.7 403.9 490.7 396.9V387.4C490.7 380.6 485.5 377.7 480.2 379.8Z" />
      <path d="M480.2 430.6L460 438.7C454 441.2 451.2 445.7 451.2 451.7V462.2C451.2 468.7 456 471.8 461.5 469.5L480 462.3C487 459.4 490.7 454.7 490.7 447.7V438.2C490.7 431.4 485.5 428.5 480.2 430.6Z" />
    </svg>
  )
}

// Small line icons in the brand colour, drawn as SVG (the image renderer can't
// use the app's icon components, and the font has no "★"). Each is ONE <path>:
// the renderer fails on React fragments ("Cannot convert a Symbol value").
type IconKind = 'book' | 'film' | 'tv' | 'star'
const ICON_PATHS: Record<Exclude<IconKind, 'star'>, string> = {
  book: 'M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z',
  film: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M7 3v18 M17 3v18 M3 8h4 M3 12h18 M3 16h4 M17 8h4 M17 16h4',
  tv: 'M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z M17 2l-5 5-5-5',
}
const STAR_PATH = 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z'

function Icon({ kind, size }: { kind: IconKind; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      {kind === 'star' ? (
        <path d={STAR_PATH} fill={PRIMARY} />
      ) : (
        <path d={ICON_PATHS[kind]} fill="none" stroke={PRIMARY} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  )
}

// One stat, as on the share card: icon + bold number, small uppercase label.
// Every element with text has display:flex and ONE text child: the renderer
// rejects a div with several child nodes unless it is a flex container (that
// once made the whole image fail with a 500).
function Stat({ kind, value, label }: { kind: IconKind; value: string; label: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Icon kind={kind} size={36} />
        <div style={{ display: 'flex', fontSize: 56, fontWeight: 700, color: INK, lineHeight: 1 }}>{value}</div>
      </div>
      <div style={{ display: 'flex', fontSize: 20, letterSpacing: 3, color: MUTED, marginTop: 12 }}>{label}</div>
    </div>
  )
}

/** Renders the link-preview card for /u/<id> — the in-app share card laid out
 *  horizontally (falls back to a plain brand card when the profile can't be
 *  loaded). */
export async function renderProfileImage(id: string): Promise<ImageResponse> {
  const [card, fonts] = await Promise.all([getPublicProfileCard(id), loadFonts()])
  const avatar = card ? await avatarDataUrl(card.avatar_url) : null

  const stats: { kind: IconKind; value: string; label: string }[] = []
  if (card?.stats) {
    const s = card.stats
    if (s.books) stats.push({ kind: 'book', value: String(s.books), label: s.books === 1 ? 'BOOK' : 'BOOKS' })
    if (s.movies) stats.push({ kind: 'film', value: String(s.movies), label: s.movies === 1 ? 'FILM' : 'FILMS' })
    if (s.series) stats.push({ kind: 'tv', value: String(s.series), label: 'SERIES' })
  }
  if (card?.rating) stats.push({ kind: 'star', value: card.rating.average.toFixed(1), label: 'AVG' })

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '48px 64px',
          color: INK,
          fontFamily: ONEST_STACK,
          background: `radial-gradient(circle at 22% 30%, rgba(${GLOW},0.38), transparent 58%), ${BG}`,
        }}
      >
        {/* logo, top — as on the share card */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Logo size={34} />
          <div style={{ display: 'flex', fontSize: 20, letterSpacing: 5, color: INK }}>SOMESHELF.COM</div>
        </div>

        {card ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {/* identity + stats */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 60 }}>
              {/* The renderer ignores overflow:hidden for clipping, so the photo
                  is rounded itself, inside a ring drawn by the wrapper. */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 312, height: 312, borderRadius: 9999, border: `4px solid ${LINE}`, flexShrink: 0 }}>
                {avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatar} width={296} height={296} style={{ borderRadius: 9999, objectFit: 'cover' }} alt="" />
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 296, height: 296, borderRadius: 9999, background: LINE, color: INK, fontSize: 110, fontWeight: 700 }}>
                    {initials(card.name)}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', fontSize: 84, fontWeight: 700, lineHeight: 1.05 }}>{clip(card.name, 16)}</div>
                <div style={{ display: 'flex', fontSize: 38, color: MUTED, marginTop: 8 }}>{`@${clip(card.username, 22)}`}</div>
                {stats.length > 0 && (
                  <div style={{ display: 'flex', gap: 44, marginTop: 36, paddingTop: 32, borderTop: `1px solid ${LINE}` }}>
                    {stats.slice(0, 4).map((s) => (
                      <Stat key={s.label} kind={s.kind} value={s.value} label={s.label} />
                    ))}
                  </div>
                )}
              </div>
            </div>

          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <Logo size={110} />
            <div style={{ display: 'flex', fontSize: 64, fontWeight: 700, marginTop: 26 }}>SomeShelf</div>
            <div style={{ display: 'flex', fontSize: 28, color: MUTED, marginTop: 10 }}>Your books and films, all in one shelf.</div>
          </div>
        )}

        {/* bottom spacer so the middle block sits centred between logo and edge */}
        <div style={{ display: 'flex', height: 34 }} />
      </div>
    ),
    { ...PROFILE_IMAGE_SIZE, fonts },
  )
}
