'use client'

import { useEffect, useState } from 'react'
import { Bookmark } from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  PromptSnippets,
  type PromptSnippetItem,
} from '@/components/ui/prompt-snippets'
import type { TideRuntimeStore } from '@/lib/tidert/client'

/**
 * Connected prompt snippet library wired directly onto TideRT `/v1`:
 * - `GET /v1/agents/{agent}/snippets`
 * - `PUT /v1/agents/{agent}/snippets/{snippet}`
 * - `DELETE /v1/agents/{agent}/snippets/{snippet}`
 */
export function TideSnippetsPanel({
  store,
  onSelectSnippet,
  sendOnSelect = false,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  onSelectSnippet?: (snippet: PromptSnippetItem) => void
  sendOnSelect?: boolean
  locale?: string
  className?: string
}) {
  const {
    state,
    loadSnippets,
    saveSnippet,
    deleteSnippet,
    sendMessage,
  } = useTideRuntime(store)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void loadSnippets()
  }, [loadSnippets, state.agent])

  return (
    <PromptSnippets
      snippets={state.snippets.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        emoji: item.emoji,
        tags: item.tags,
        updatedAt: item.updated_at,
      }))}
      saving={saving}
      deletingId={deletingId}
      error={error}
      locale={locale}
      className={className}
      onSelect={
        onSelectSnippet || sendOnSelect
          ? (snippet) => {
              onSelectSnippet?.(snippet)
              if (sendOnSelect) {
                void sendMessage(snippet.body)
              }
            }
          : undefined
      }
      onSave={async (input) => {
        setSaving(true)
        setError(null)
        try {
          await saveSnippet(input)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to save snippet')
        } finally {
          setSaving(false)
        }
      }}
      onDelete={async (snippetId) => {
        setDeletingId(snippetId)
        setError(null)
        try {
          await deleteSnippet(snippetId)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to delete snippet')
        } finally {
          setDeletingId(null)
        }
      }}
    />
  )
}

/**
 * Compact popover button for saved user prompt snippets (`/v1/agents/{agent}/snippets`).
 */
export function TideSnippetsPopover({
  store,
  onSelectSnippet,
  sendOnSelect = false,
  locale,
}: {
  store?: TideRuntimeStore
  onSelectSnippet?: (snippet: PromptSnippetItem) => void
  sendOnSelect?: boolean
  locale?: string
}) {
  const { state, loadSnippets } = useTideRuntime(store)
  const [open, setOpen] = useState(false)
  const isFr = locale?.startsWith('fr') ?? false
  const label = isFr ? 'Snippets' : 'Snippets'
  const titleLabel = isFr ? 'Prompts enregistrés' : 'Saved prompt snippets'

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (nextOpen) void loadSnippets()
      }}
    >
      <PopoverTrigger
        render={
          <Button variant="ghost" size="xs" aria-label={label}>
            <Bookmark aria-hidden />
            <span className="hidden md:inline">{label}</span>
            {state.snippets.length > 0 ? (
              <Badge variant="outline" size="sm">
                {String(state.snippets.length)}
              </Badge>
            ) : null}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-88 sm:w-96">
        <div className="flex w-full flex-col gap-2.5">
          <PopoverHeader>
            <PopoverTitle>{titleLabel}</PopoverTitle>
          </PopoverHeader>
          <TideSnippetsPanel
            store={store}
            locale={locale}
            sendOnSelect={sendOnSelect}
            onSelectSnippet={(snippet) => {
              onSelectSnippet?.(snippet)
              setOpen(false)
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
