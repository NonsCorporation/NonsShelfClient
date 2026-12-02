'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useEditor, EditorContent, type Editor } from '@tiptap/react'
import { BsTypeBold, BsTypeItalic, BsEyeSlash, BsBlockquoteLeft, BsListUl, BsLink45Deg } from 'react-icons/bs'
import { IoBookOutline, IoClose, IoCreateOutline, IoSearch } from 'react-icons/io5'
import { postExtensions } from '@/components/review/reviewExtensions'
import { activityService, updatePost, type Activity } from '@/services/activityService'
import { catalogService, type CatalogItem } from '@/services/catalogService'
import { libraryService } from '@/services/libraryService'
import type { MediaItem, MediaType } from '@/types'
import { loadLinkPreview, type LinkPreview } from '@/lib/linkPreview'
import { mediaPath } from '@/lib/paths'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import BoringAvatar from '@/components/ui/BoringAvatar'
import BookCover from '@/components/media/BookCover'
import TypeBadge from '@/components/badges/TypeBadge'
import OfficialToggle from '@/components/official/OfficialToggle'
import { useIsAdmin } from '@/lib/useIsAdmin'

// Matches SomeShelf book/film/series links (absolute or site-relative) anywhere
// in the editor HTML so we can show a live "Mentions" preview as the user types
// or pastes links.
const MENTION_LINK_RE = /(?:https?:\/\/[^\s"'<>]+)?\/(?:b|m)\/([a-zA-Z0-9-]+)/gi

function extractMediaIds(html: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const m of html.matchAll(MENTION_LINK_RE)) {
    const token = m[1].replace(/[.,;:!?)]+$/, '')
    if (!token) continue
    const key = token.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(token)
    if (out.length >= 20) break
  }
  return out
}

function ToolbarButton({
  active,
  title,
  onToggle,
  children,
}: {
  active?: boolean
  title: string
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onMouseDown={(e) => {
        e.preventDefault()
        onToggle()
      }}
      className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
        active
          ? 'bg-nonsprimary/15 text-nonsprimary'
          : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
      }`}
    >
      {children}
    </button>
  )
}

type PickableMedia = {
  id: string
  uuid?: string
  type: MediaType
  title: string
  author?: string
  director?: string
  year?: number
  coverUrl?: string
}

function MentionRow({ item, onPick }: { item: PickableMedia; onPick: (item: PickableMedia) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPick(item)}
      className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
    >
      <span className="relative block aspect-[2/3] w-7 flex-shrink-0">
        <BookCover url={item.coverUrl} title={item.title} author={item.author} className="h-full w-full rounded object-cover" />
        <TypeBadge type={item.type} position="top-0 right-0" size="h-3.5 w-3.5" iconSize="h-2 w-2" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-[var(--text)]">{item.title}</span>
        <span className="block truncate text-xs text-[var(--text-muted)]">
          {[item.author || item.director, item.year].filter(Boolean).join(' · ')}
        </span>
      </span>
    </button>
  )
}

function MentionPicker({
  onPick,
  onClose,
}: {
  onPick: (item: PickableMedia) => void
  onClose: () => void
}) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [myLibrary, setMyLibrary] = useState<MediaItem[]>([])
  const [globalResults, setGlobalResults] = useState<CatalogItem[]>([])
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // Load the viewer's library once so library matches appear first and instantly.
  useEffect(() => {
    if (!user) return
    let cancelled = false
    libraryService
      .getItems()
      .then((items) => {
        if (!cancelled) setMyLibrary(items)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user])

  useEffect(() => {
    const trimmed = q.trim()
    if (!trimmed) {
      setGlobalResults([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    const timer = setTimeout(() => {
      catalogService
        .getCatalog(trimmed)
        .then((rows) => {
          if (!cancelled) setGlobalResults(rows.slice(0, 8))
        })
        .catch(() => {
          if (!cancelled) setGlobalResults([])
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q])

  const trimmed = q.trim()

  const libraryMatches = useMemo(() => {
    if (!trimmed) return myLibrary.slice(0, 5)
    const needle = trimmed.toLowerCase()
    const matched = myLibrary.filter((it) => {
      const hay = `${it.title} ${it.author ?? ''}`.toLowerCase()
      return hay.includes(needle)
    })
    matched.sort((a, b) => {
      const aStarts = a.title.toLowerCase().startsWith(needle) ? 0 : 1
      const bStarts = b.title.toLowerCase().startsWith(needle) ? 0 : 1
      return aStarts - bStarts
    })
    return matched.slice(0, 5)
  }, [myLibrary, trimmed])

  // Exclude items already shown in the "From your library" section.
  const dedupedGlobal = useMemo(() => {
    if (!trimmed) return []
    const libIds = new Set(libraryMatches.map((it) => String(it.id)))
    const libUuids = new Set(libraryMatches.map((it) => it.uuid).filter(Boolean))
    return globalResults
      .filter((it) => !libIds.has(String(it.id)) && (!it.uuid || !libUuids.has(it.uuid)))
      .slice(0, 6)
  }, [globalResults, libraryMatches, trimmed])

  const hasLibrary = libraryMatches.length > 0
  const hasGlobal = trimmed.length > 0 && (loading || dedupedGlobal.length > 0)

  return (
    <div className="border-t border-[var(--border-subtle)] bg-[var(--surface)] p-2.5">
      <div className="flex items-center gap-2">
        <IoSearch className="h-4 w-4 flex-shrink-0 text-[var(--text-muted)]" />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
          }}
          placeholder={t('mentionSearchPlaceholder')}
          className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none"
        />
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
          aria-label={t('cancel')}
        >
          <IoClose className="h-4 w-4" />
        </button>
      </div>

      {(hasLibrary || hasGlobal) && (
        <div className="mt-2 max-h-64 overflow-y-auto">
          {hasLibrary && (
            <div>
              <p className="mb-1 px-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                {t('mentionFromLibrary')}
              </p>
              <div className="flex flex-col gap-0.5">
                {libraryMatches.map((it) => (
                  <MentionRow key={`lib-${it.id}`} item={it} onPick={onPick} />
                ))}
              </div>
            </div>
          )}

          {hasGlobal && (
            <div className={hasLibrary ? 'mt-2 border-t border-[var(--divider)] pt-2' : ''}>
              <p className="mb-1 px-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                {t('mentionGlobalSearch')}
              </p>
              {loading ? (
                <p className="px-1.5 py-1 text-xs text-[var(--text-muted)]">{t('loading')}</p>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {dedupedGlobal.map((it) => (
                    <MentionRow key={`cat-${it.id}`} item={it} onPick={onPick} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ComposerToolbar({
  editor,
  mentionOpen,
  onToggleMention,
  onInsertLink,
}: {
  editor: Editor
  mentionOpen: boolean
  onToggleMention: () => void
  onInsertLink: () => void
}) {
  const { t } = useLanguage()
  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-[var(--border-subtle)] px-2 py-1.5">
      <ToolbarButton title="Bold" active={editor.isActive('bold')} onToggle={() => editor.chain().focus().toggleBold().run()}>
        <BsTypeBold className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="Italic" active={editor.isActive('italic')} onToggle={() => editor.chain().focus().toggleItalic().run()}>
        <BsTypeItalic className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="Spoiler" active={editor.isActive('spoiler')} onToggle={() => editor.chain().focus().toggleSpoiler().run()}>
        <BsEyeSlash className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="Quote" active={editor.isActive('blockquote')} onToggle={() => editor.chain().focus().toggleBlockquote().run()}>
        <BsBlockquoteLeft className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="List" active={editor.isActive('bulletList')} onToggle={() => editor.chain().focus().toggleBulletList().run()}>
        <BsListUl className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="Link" active={editor.isActive('link')} onToggle={onInsertLink}>
        <BsLink45Deg className="h-4 w-4" />
      </ToolbarButton>

      <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault()
          onToggleMention()
        }}
        className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors ${
          mentionOpen
            ? 'bg-nonsprimary/15 text-nonsprimary'
            : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
        }`}
      >
        <IoBookOutline className="h-3.5 w-3.5" />
        <span>{t('mentionMedia')}</span>
      </button>
    </div>
  )
}

const POST_DRAFT_KEY = 'someshelf:post-draft'

type SavedDraft = { html: string; official?: boolean }

function loadPostDraft(): SavedDraft | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(POST_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SavedDraft
    if (parsed && typeof parsed.html === 'string' && parsed.html.trim()) {
      return { html: parsed.html, official: !!parsed.official }
    }
  } catch {
    /* ignore malformed or unavailable storage */
  }
  return null
}

function savePostDraft(draft: SavedDraft | null) {
  if (typeof window === 'undefined') return
  try {
    if (!draft || !draft.html.trim()) {
      window.localStorage.removeItem(POST_DRAFT_KEY)
    } else {
      window.localStorage.setItem(POST_DRAFT_KEY, JSON.stringify(draft))
    }
  } catch {
    /* ignore quota / private-mode storage errors */
  }
}

function draftPreviewText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

export default function PostComposer({ onPosted }: { onPosted: () => void }) {
  const { user } = useAuth()
  const { t } = useLanguage()
  const isAdmin = useIsAdmin()
  const [open, setOpen] = useState(false)
  const [html, setHtml] = useState('')
  const [official, setOfficial] = useState(false)
  const [draftHydrated, setDraftHydrated] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [mentionOpen, setMentionOpen] = useState(false)
  const [previews, setPreviews] = useState<LinkPreview[]>([])

  const editor = useEditor({
    immediatelyRender: false,
    extensions: postExtensions(t('writePostPlaceholder')),
    content: '',
    editorProps: {
      attributes: {
        class: 'review-editor outline-none',
        style: 'min-height: 5.5rem',
      },
    },
    onUpdate: ({ editor: ed }) => {
      setHtml(ed.isEmpty ? '' : ed.getHTML())
      if (error) setError('')
    },
  })

  // Restore any saved draft from localStorage once the editor mounts.
  useEffect(() => {
    if (!editor || draftHydrated) return
    const saved = loadPostDraft()
    if (saved) {
      editor.commands.setContent(saved.html, { emitUpdate: false })
      setHtml(saved.html)
      if (saved.official) setOfficial(true)
    }
    setDraftHydrated(true)
  }, [editor, draftHydrated])

  // Auto-save draft to localStorage whenever the body or official toggle changes.
  useEffect(() => {
    if (!draftHydrated) return
    savePostDraft(html.trim() ? { html, ...(official ? { official: true } : {}) } : null)
  }, [html, official, draftHydrated])

  // Live-resolve any SomeShelf /b/<id> or /m/<id> links inside the editor into
  // a live "Mentions" preview strip at the bottom of the composer.
  const mentionIds = useMemo(() => extractMediaIds(html), [html])
  const mentionKey = mentionIds.join(',')

  useEffect(() => {
    if (mentionIds.length === 0) {
      setPreviews([])
      return
    }
    let cancelled = false
    Promise.all(mentionIds.map((id) => loadLinkPreview({ kind: 'media', id }))).then((resolved) => {
      if (cancelled) return
      const seen = new Set<string>()
      const valid: LinkPreview[] = []
      for (const p of resolved) {
        if (!p || seen.has(p.href)) continue
        seen.add(p.href)
        valid.push(p)
      }
      setPreviews(valid)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mentionKey])

  if (!user) return null

  const insertLink = () => {
    if (!editor) return
    const prev = editor.getAttributes('link').href as string | undefined
    const raw = window.prompt('URL', prev || 'https://someshelf.com/b/')
    if (raw === null) return
    const url = raw.trim()
    if (!url) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }
    const { from, to } = editor.state.selection
    if (from === to) {
      editor
        .chain()
        .focus()
        .insertContent(`<a href="${url.replace(/"/g, '&quot;')}">${url}</a> `)
        .run()
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
    }
  }

  const insertMediaMention = (it: PickableMedia) => {
    if (!editor) return
    const href = mediaPath(it)
    const safeTitle = it.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    editor.chain().focus().insertContent(`<a href="${href}">${safeTitle}</a> `).run()
    setMentionOpen(false)
  }

  const submit = async () => {
    if (!html.trim() || submitting) return
    setSubmitting(true)
    setError('')
    try {
      const ok = await activityService.createPost(html, isAdmin && official)
      if (!ok) {
        setError(t('postError'))
        return
      }
      editor?.commands.clearContent()
      setHtml('')
      setOfficial(false)
      savePostDraft(null)
      setPreviews([])
      setMentionOpen(false)
      setOpen(false)
      onPosted()
    } catch {
      setError(t('postError'))
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) {
    const draftSnippet = draftPreviewText(html)
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true)
          setTimeout(() => editor?.commands.focus('end'), 30)
        }}
        className="mb-5 flex w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--border)]"
      >
        <span className="flex-shrink-0 overflow-hidden rounded-full" style={{ width: 32, height: 32 }}>
          {user.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatar_url} alt={user.name || user.username} className="h-8 w-8 rounded-full object-cover" />
          ) : (
            <BoringAvatar size={32} name={`user-${user.id}`} />
          )}
        </span>
        <span className={`min-w-0 flex-1 truncate text-sm ${draftSnippet ? 'text-[var(--text)]' : 'text-[var(--placeholder)]'}`}>
          {draftSnippet || t('writePostPlaceholder')}
        </span>
        {draftSnippet && (
          <span className="flex-shrink-0 rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-semibold text-nonsprimary">
            {t('postDraft')}
          </span>
        )}
        <IoCreateOutline className="h-4 w-4 flex-shrink-0 text-[var(--text-muted)]" />
      </button>
    )
  }

  return (
    <div
      className="mb-6 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--container)]"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault()
          void submit()
        }
      }}
    >
      {editor && (
        <ComposerToolbar
          editor={editor}
          mentionOpen={mentionOpen}
          onToggleMention={() => setMentionOpen((v) => !v)}
          onInsertLink={insertLink}
        />
      )}

      <div className="px-3.5 py-3 text-[15px] leading-6 text-[var(--text)]">
        <EditorContent editor={editor} />
      </div>

      {mentionOpen && (
        <MentionPicker
          onPick={insertMediaMention}
          onClose={() => setMentionOpen(false)}
        />
      )}

      {/* Live Mentions preview */}
      {previews.length > 0 && (
        <div className="border-t border-[var(--divider)] bg-[var(--surface)] px-3.5 py-2.5">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {t('postMentions')}
          </p>
          <div className="flex flex-col gap-1">
            {previews.map((p) => (
              <a
                key={p.href}
                href={p.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group -mx-1.5 flex items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="relative block aspect-[2/3] w-7 flex-shrink-0">
                  <BookCover url={p.image} title={p.title} alt={p.title} className="h-full w-full rounded object-cover" />
                  {p.mediaType && (
                    <TypeBadge type={p.mediaType} position="top-0 right-0" size="h-3.5 w-3.5" iconSize="h-2 w-2" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-nonsprimary group-hover:underline">
                    {p.title}
                  </span>
                  {p.subtitle && <span className="block truncate text-[11px] text-[var(--text-muted)]">{p.subtitle}</span>}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="border-t border-[var(--divider)] px-3.5 py-2.5">
          <OfficialToggle checked={official} onChange={setOfficial} disabled={submitting} className="w-full" />
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-[var(--divider)] px-3.5 py-2.5">
        <span className="truncate text-xs text-nonslightred">{error}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              setMentionOpen(false)
            }}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={!html.trim() || submitting}
            onClick={() => void submit()}
            className="rounded-lg bg-nonsprimary px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-nonsprimaryfocus disabled:opacity-40"
          >
            {submitting ? t('posting') : t('postSubmit')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Inline rich-text editor for editing an existing standalone post. */
export function EditPostEditor({
  post,
  onSaved,
  onCancel,
}: {
  post: Activity
  onSaved: (updated: Activity) => void
  onCancel: () => void
}) {
  const { t } = useLanguage()
  const isAdmin = useIsAdmin()
  const [html, setHtml] = useState(post.text ?? '')
  const [official, setOfficial] = useState(!!post.official)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [mentionOpen, setMentionOpen] = useState(false)
  const [previews, setPreviews] = useState<LinkPreview[]>([])

  const editor = useEditor({
    immediatelyRender: false,
    extensions: postExtensions(t('writePostPlaceholder')),
    content: post.text ?? '',
    editorProps: {
      attributes: {
        class: 'review-editor outline-none',
        style: 'min-height: 5.5rem',
      },
    },
    onUpdate: ({ editor: ed }) => {
      setHtml(ed.isEmpty ? '' : ed.getHTML())
      if (error) setError('')
    },
  })

  useEffect(() => {
    if (editor) {
      setTimeout(() => editor.commands.focus('end'), 30)
    }
  }, [editor])

  const mentionIds = useMemo(() => extractMediaIds(html), [html])
  const mentionKey = mentionIds.join(',')

  useEffect(() => {
    if (mentionIds.length === 0) {
      setPreviews([])
      return
    }
    let cancelled = false
    Promise.all(mentionIds.map((id) => loadLinkPreview({ kind: 'media', id }))).then((resolved) => {
      if (cancelled) return
      const seen = new Set<string>()
      const valid: LinkPreview[] = []
      for (const p of resolved) {
        if (p && !seen.has(p.href)) {
          seen.add(p.href)
          valid.push(p)
        }
      }
      setPreviews(valid)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mentionKey])

  const insertLink = () => {
    if (!editor) return
    const current = (editor.getAttributes('link').href as string | undefined) ?? ''
    const raw = window.prompt(t('insertLinkPrompt'), current)
    if (raw === null) return
    const url = raw.trim()
    if (!url) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }
    const { from, to } = editor.state.selection
    if (from === to) {
      editor
        .chain()
        .focus()
        .insertContent(`<a href="${url.replace(/"/g, '&quot;')}">${url}</a> `)
        .run()
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
    }
  }

  const insertMediaMention = (it: PickableMedia) => {
    if (!editor) return
    const href = mediaPath(it)
    const safeTitle = it.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    editor.chain().focus().insertContent(`<a href="${href}">${safeTitle}</a> `).run()
    setMentionOpen(false)
  }

  const save = async () => {
    if (!html.trim() || saving) return
    setSaving(true)
    setError('')
    try {
      const updated = await updatePost(
        post.postUuid || post.postId,
        html,
        isAdmin ? official : undefined,
      )
      if (!updated) {
        setError(t('postError'))
        return
      }
      onSaved(updated)
    } catch {
      setError(t('postError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault()
          void save()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          onCancel()
        }
      }}
    >
      {editor && (
        <ComposerToolbar
          editor={editor}
          mentionOpen={mentionOpen}
          onToggleMention={() => setMentionOpen((v) => !v)}
          onInsertLink={insertLink}
        />
      )}

      <div className="px-3.5 py-3 text-[15px] leading-6 text-[var(--text)]">
        <EditorContent editor={editor} />
      </div>

      {mentionOpen && (
        <MentionPicker
          onPick={insertMediaMention}
          onClose={() => setMentionOpen(false)}
        />
      )}

      {previews.length > 0 && (
        <div className="border-t border-[var(--divider)] bg-[var(--container)] px-3.5 py-2.5">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {t('postMentions')}
          </p>
          <div className="flex flex-col gap-1">
            {previews.map((p) => (
              <a
                key={p.href}
                href={p.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group -mx-1.5 flex items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="relative block aspect-[2/3] w-7 flex-shrink-0">
                  <BookCover url={p.image} title={p.title} alt={p.title} className="h-full w-full rounded object-cover" />
                  {p.mediaType && (
                    <TypeBadge type={p.mediaType} position="top-0 right-0" size="h-3.5 w-3.5" iconSize="h-2 w-2" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-nonsprimary group-hover:underline">
                    {p.title}
                  </span>
                  {p.subtitle && <span className="block truncate text-[11px] text-[var(--text-muted)]">{p.subtitle}</span>}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="border-t border-[var(--divider)] px-3.5 py-2.5">
          <OfficialToggle checked={official} onChange={setOfficial} disabled={saving} className="w-full" />
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-[var(--divider)] px-3.5 py-2.5">
        <span className="truncate text-xs text-nonslightred">{error}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={!html.trim() || saving}
            onClick={() => void save()}
            className="rounded-lg bg-nonsprimary px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-nonsprimaryfocus disabled:opacity-40"
          >
            {saving ? t('saving') : t('save')}
          </button>
        </div>
      </div>
    </div>
  )
}
