'use client'

import { useMemo, useState } from 'react'
import {
  Bookmark,
  CornerDownLeft,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

export type PromptSnippetItem = {
  id: string
  title: string
  body: string
  emoji?: string
  tags?: string[]
  updatedAt?: string
}

export type PromptSnippetInput = {
  id?: string
  title: string
  body: string
  emoji?: string
  tags?: string[]
}

/**
 * Pure, backend-agnostic reusable prompt snippet library & CRUD manager.
 *
 * Works standalone inside a popover, drawer, or sidebar and emits `onSelect`
 * so any prompt composer or terminal input can insert or send saved templates.
 */
export function PromptSnippets({
  snippets,
  onSelect,
  onSave,
  onDelete,
  saving = false,
  deletingId = null,
  error,
  locale,
  className,
}: {
  snippets: PromptSnippetItem[]
  onSelect?: (snippet: PromptSnippetItem) => void
  onSave?: (input: PromptSnippetInput) => void | Promise<void>
  onDelete?: (snippetId: string) => void | Promise<void>
  saving?: boolean
  deletingId?: string | null
  error?: string | null
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(false)
  const [editId, setEditId] = useState<string | undefined>(undefined)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [tagsText, setTagsText] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return snippets
    return snippets.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        item.tags?.some((tag) => tag.toLowerCase().includes(q)),
    )
  }, [query, snippets])

  const openCreate = () => {
    setEditId(undefined)
    setTitle('')
    setBody('')
    setTagsText('')
    setEditing(true)
  }

  const openEdit = (item: PromptSnippetItem) => {
    setEditId(item.id)
    setTitle(item.title)
    setBody(item.body)
    setTagsText(item.tags?.join(', ') ?? '')
    setEditing(true)
  }

  const closeForm = () => {
    setEditing(false)
    setEditId(undefined)
    setTitle('')
    setBody('')
    setTagsText('')
  }

  return (
    <div
      data-slot="prompt-snippets"
      className={cn('flex w-full flex-col gap-2.5', className)}
    >
      <div className="flex items-center justify-between gap-2">
        <InputGroup className="min-w-0 flex-1">
          <InputGroupAddon>
            <Search className="size-3 text-muted-foreground" aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isFr ? 'Filtrer les snippets...' : 'Filter snippets...'}
            aria-label={isFr ? 'Filtrer les snippets' : 'Filter snippets'}
          />
        </InputGroup>

        {onSave && !editing ? (
          <Button variant="secondary" size="xs" onClick={openCreate}>
            <Plus aria-hidden />
            <span>{isFr ? 'Nouveau' : 'New'}</span>
          </Button>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {editing && onSave ? (
        <form
          className="flex flex-col gap-2 rounded-xl border border-border/80 bg-muted/35 p-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!title.trim() || !body.trim()) return
            const tags = tagsText
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
            void Promise.resolve(
              onSave({
                id: editId,
                title: title.trim(),
                body: body.trim(),
                tags: tags.length > 0 ? tags : undefined,
              }),
            ).then(() => {
              closeForm()
            })
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              {editId
                ? isFr
                  ? 'Modifier le snippet'
                  : 'Edit snippet'
                : isFr
                  ? 'Nouveau snippet'
                  : 'New snippet'}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={isFr ? 'Fermer' : 'Close'}
              onClick={closeForm}
            >
              <X aria-hidden />
            </Button>
          </div>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={isFr ? 'Titre (ex: Audit sécurité PR)' : 'Title (e.g. PR security review)'}
            aria-label={isFr ? 'Titre du snippet' : 'Snippet title'}
          />
          <Textarea
            rows={3}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={isFr ? 'Contenu du prompt réutilisable...' : 'Reusable prompt template...'}
            aria-label={isFr ? 'Contenu du snippet' : 'Snippet prompt'}
          />
          <Input
            value={tagsText}
            onChange={(event) => setTagsText(event.target.value)}
            placeholder={isFr ? 'Tags optionnels (ex: review, tests)' : 'Optional tags (e.g. review, tests)'}
            aria-label={isFr ? 'Tags' : 'Tags'}
          />
          <div className="flex justify-end gap-1.5">
            <Button type="button" variant="ghost" size="xs" onClick={closeForm}>
              <span>{isFr ? 'Annuler' : 'Cancel'}</span>
            </Button>
            <Button
              type="submit"
              size="xs"
              loading={saving}
              disabled={!title.trim() || !body.trim()}
            >
              <span>{isFr ? 'Enregistrer' : 'Save'}</span>
            </Button>
          </div>
        </form>
      ) : null}

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/70 px-4 py-6 text-center">
          <Bookmark className="size-4 text-muted-foreground" aria-hidden />
          <p className="text-xs text-muted-foreground">
            {snippets.length === 0
              ? isFr
                ? 'Aucun snippet enregistré.'
                : 'No saved prompt snippets yet.'
              : isFr
                ? 'Aucun snippet ne correspond à la recherche.'
                : 'No snippets match your filter.'}
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {filtered.map((item) => (
            <li
              key={item.id}
              data-slot="prompt-snippet-item"
              className="group flex flex-col gap-1.5 rounded-xl border border-border/75 bg-card/85 p-2.5 transition-colors hover:border-border"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.emoji ? <span aria-hidden>{item.emoji}</span> : null}
                    <span className="truncate text-xs font-semibold text-foreground">
                      {item.title}
                    </span>
                    {item.tags?.map((tag) => (
                      <Badge key={tag} variant="outline" size="sm">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {item.body}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  {onSelect ? (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => onSelect(item)}
                    >
                      <CornerDownLeft aria-hidden />
                      <span>{isFr ? 'Insérer' : 'Insert'}</span>
                    </Button>
                  ) : null}
                  {onSave ? (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={isFr ? 'Modifier' : 'Edit'}
                      onClick={() => openEdit(item)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                  ) : null}
                  {onDelete ? (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      loading={deletingId === item.id}
                      aria-label={isFr ? 'Supprimer' : 'Delete'}
                      onClick={() => {
                        void onDelete(item.id)
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
