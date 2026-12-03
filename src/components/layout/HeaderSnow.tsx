'use client'

import { useEffect, useState } from 'react'

// A slow, soft snowfall over the desktop header and a little below it, shown
// only over the holidays (25 Dec – 13 Jan, inclusive). Pure CSS animation (no canvas / rAF), so it costs
// next to nothing; pointer-events are off so it never blocks a click.
// Mounted inside <Header>, which is desktop-only and slides away on scroll —
// the snow does both for free.

const FLAKES = 44

type Flake = { left: number; size: number; opacity: number; duration: number; delay: number; sway: number }

// Deterministic "random" (seeded LCG) so the flakes are stable between renders.
function makeFlakes(): Flake[] {
  let seed = 20251201
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  return Array.from({ length: FLAKES }, () => ({
    left: rnd() * 100,
    size: 2 + rnd() * 3, // 2–5px
    opacity: 0.35 + rnd() * 0.5,
    duration: 16 + rnd() * 14, // 16–30s: slow
    delay: -rnd() * 30, // negative: already mid-fall on load
    sway: (rnd() - 0.5) * 48, // px of sideways drift
  }))
}

// 25 Dec – 13 Jan inclusive, by the visitor's local date (the range wraps the new year).
const isSnowSeason = (d: Date = new Date()) => {
  const m = d.getMonth() // 0 = Jan
  const day = d.getDate()
  return (m === 11 && day >= 25) || (m === 0 && day <= 13)
}

export default function HeaderSnow() {
  const [flakes, setFlakes] = useState<Flake[] | null>(null)

  // Decided on the client after mount, so server HTML never depends on the date.
  useEffect(() => {
    if (isSnowSeason()) setFlakes(makeFlakes())
  }, [])

  if (!flakes) return null
  return (
    <div aria-hidden className="header-snow pointer-events-none absolute inset-x-0 top-0 h-[136px] overflow-hidden">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="header-snow-flake"
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            ['--snow-o' as string]: f.opacity,
            ['--snow-sway' as string]: `${f.sway}px`,
          }}
        />
      ))}
    </div>
  )
}
