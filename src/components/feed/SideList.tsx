'use client'

import type { ReactNode } from 'react'
import { Link } from '@/lib/router'
import BookCover from '@/components/media/BookCover'

export type SideListItem = {
  key: string | number
  to: string
  title: string
  coverUrl?: string
  author?: string
  sub?: string
}

/** A side-column card listing works as rows, like the "In progress" card above it. */
export default function SideList({
  title,
  items,
  footer,
}: {
  title: ReactNode
  items: SideListItem[]
  footer?: ReactNode
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--container)] p-4">
      <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">{title}</h2>
      <div className="flex flex-col divide-y divide-[var(--border-subtle)]">
        {items.map((it) => (
          <Link key={it.key} to={it.to} className="group flex items-center gap-3 py-2 first:pt-0 last:pb-0">
            <div className="relative aspect-[2/3] w-10 flex-shrink-0">
              <BookCover
                url={it.coverUrl}
                title={it.title}
                author={it.author}
                alt={it.title}
                className="h-full w-full rounded-[3px] object-cover shadow-[var(--cover-shadow)]"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[var(--text)] group-hover:text-nonsprimary">{it.title}</p>
              {it.sub && <p className="truncate text-xs text-[var(--text-muted)]">{it.sub}</p>}
            </div>
          </Link>
        ))}
      </div>
      {footer}
    </div>
  )
}
