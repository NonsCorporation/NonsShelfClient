'use client'

import { useEffect, useState } from 'react'
import { authedFetch } from '@/lib/api'
import { IoCheckmarkCircle, IoRefreshOutline, IoSparklesOutline } from 'react-icons/io5'

type SyncReport = {
  schema_version: number
  users_accepted: number
  users_rejected: number
  media_accepted: number
  media_rejected: number
  interactions_accepted: number
  interactions_rejected: number
  duration_ms: number
}

export default function WalrusAdmin() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [confirmBreaking, setConfirmBreaking] = useState(false)
  const [report, setReport] = useState<SyncReport | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    authedFetch('/api/admin/walrus/status')
      .then((res) => (res.ok ? res.json() : { enabled: false }))
      .then((data: { enabled?: boolean }) => alive && setEnabled(!!data.enabled))
      .catch(() => alive && setEnabled(false))
    return () => {
      alive = false
    }
  }, [])

  const runSync = async () => {
    setSyncing(true)
    setError('')
    setReport(null)
    try {
      const qs = confirmBreaking ? '?confirm_breaking=true' : ''
      const res = await authedFetch(`/api/admin/walrus/sync${qs}`, { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(body.error || `Sync failed (${res.status})`)
        return
      }
      setReport(body as SyncReport)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sync failed')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="mt-6 flex flex-col gap-4">
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <IoSparklesOutline className="h-4 w-4 text-nonsprimary" />
            <h2 className="text-sm font-semibold text-[var(--text)]">WALRUS Recommendation Engine</h2>
          </div>
          {enabled !== null && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                enabled
                  ? 'bg-emerald-500/12 text-emerald-500'
                  : 'bg-[var(--container-2)] text-[var(--text-muted)]'
              }`}
            >
              {enabled ? 'Configured' : 'Not configured'}
            </span>
          )}
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
          Pushes SomeShelf&apos;s embedded YAML schema to WALRUS and backfills all users, catalog media (with genres),
          shelf entries, ratings, favorites, and curated list items directly from Postgres.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!enabled || syncing}
            onClick={() => void runSync()}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-nonsprimary px-4 text-sm font-semibold text-white transition-colors hover:bg-nonsprimaryfocus disabled:opacity-40"
          >
            <IoRefreshOutline className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing…' : 'Sync WALRUS now'}</span>
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-muted)]">
            <input
              type="checkbox"
              checked={confirmBreaking}
              onChange={(e) => setConfirmBreaking(e.target.checked)}
              className="accent-nonsprimary"
            />
            <span>Confirm breaking schema changes</span>
          </label>
        </div>

        {enabled === false && (
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            Set <code className="rounded bg-[var(--container-2)] px-1 py-0.5">WALRUS_URL</code> and{' '}
            <code className="rounded bg-[var(--container-2)] px-1 py-0.5">WALRUS_KEY</code> in your server environment
            and restart the backend.
          </p>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </p>
        )}

        {report && (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-500">
              <IoCheckmarkCircle className="h-4 w-4" />
              <span>
                Sync complete in {(report.duration_ms / 1000).toFixed(2)}s (schema v{report.schema_version})
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-[var(--text)]">
              <div className="rounded-lg bg-[var(--container)] p-2">
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Users</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">
                  {report.users_accepted}
                  {report.users_rejected > 0 && (
                    <span className="ml-1 text-xs text-red-400">({report.users_rejected} rej)</span>
                  )}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--container)] p-2">
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Media</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">
                  {report.media_accepted}
                  {report.media_rejected > 0 && (
                    <span className="ml-1 text-xs text-red-400">({report.media_rejected} rej)</span>
                  )}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--container)] p-2">
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Interactions</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">
                  {report.interactions_accepted}
                  {report.interactions_rejected > 0 && (
                    <span className="ml-1 text-xs text-red-400">({report.interactions_rejected} rej)</span>
                  )}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
