'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from '@/lib/router'
import EpisodeModal from '@/components/media/EpisodeModal'

function EpisodeUrlModalInner() {
  const [searchParams] = useSearchParams()
  const urlUuid = searchParams.get('episode')?.trim() || ''
  const [activeUuid, setActiveUuid] = useState<string | null>(urlUuid || null)

  useEffect(() => {
    setActiveUuid(urlUuid || null)
  }, [urlUuid])

  return (
    <EpisodeModal
      target={activeUuid ? { kind: 'uuid', uuid: activeUuid } : null}
      onClose={() => setActiveUuid(null)}
    />
  )
}

/** Reads ?episode=<uuid> from the URL on any page and opens EpisodeModal. */
export default function EpisodeUrlModal() {
  return (
    <Suspense fallback={null}>
      <EpisodeUrlModalInner />
    </Suspense>
  )
}
