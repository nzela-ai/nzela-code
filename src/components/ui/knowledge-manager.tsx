'use client'

import { useRef, useState } from 'react'
import {
  BookOpen,
  FileText,
  Globe,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import { cn } from '@/lib/utils'

export type KnowledgeBaseItem = {
  id: string
  name: string
  createdAt?: string
}

export type KnowledgeDocumentItem = {
  id: string
  name: string
  status?: string
  size?: number
  url?: string
  folder?: string
  createdAt?: string
}

export type KnowledgeSearchHit = {
  id: string
  text: string
  source?: string
  score?: number
}

function formatByteSize(bytes?: number): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Pure, backend-agnostic RAG knowledge base & document manager.
 *
 * Supports switching across knowledge bases, uploading files, indexing web
 * URLs, deleting indexed documents, and running semantic retrieval queries.
 */
export function KnowledgeManager({
  bases,
  selectedBaseId,
  onSelectBase,
  documents,
  searchHits = [],
  onUploadFile,
  onAddUrl,
  onDeleteDocument,
  onSearch,
  uploading = false,
  searching = false,
  deletingId = null,
  error,
  locale,
  className,
}: {
  bases: KnowledgeBaseItem[]
  selectedBaseId?: string | null
  onSelectBase?: (baseId: string) => void
  documents: KnowledgeDocumentItem[]
  searchHits?: KnowledgeSearchHit[]
  onUploadFile?: (file: File) => void | Promise<void>
  onAddUrl?: (url: string) => void | Promise<void>
  onDeleteDocument?: (documentId: string) => void | Promise<void>
  onSearch?: (query: string) => void | Promise<void>
  uploading?: boolean
  searching?: boolean
  deletingId?: string | null
  error?: string | null
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const [view, setView] = useState<'documents' | 'search'>('documents')
  const [urlDraft, setUrlDraft] = useState('')
  const [queryDraft, setQueryDraft] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const activeBaseId = selectedBaseId ?? bases[0]?.id ?? ''

  return (
    <div
      data-slot="knowledge-manager"
      className={cn(
        'flex w-full flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 text-card-foreground shadow-xs',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <BookOpen className="size-4 shrink-0 text-info" aria-hidden />
          {bases.length > 1 && onSelectBase ? (
            <Select
              value={activeBaseId}
              onValueChange={(next) => {
                if (next) onSelectBase(next)
              }}
            >
              <SelectTrigger size="sm" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {bases.map((kb) => (
                  <SelectItem key={kb.id} value={kb.id}>
                    {kb.name || kb.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="truncate text-sm font-semibold text-foreground">
              {bases[0]?.name || (isFr ? 'Base de connaissances' : 'Knowledge Base')}
            </span>
          )}
          <Badge variant="outline" size="sm">
            {`${String(documents.length)} doc${documents.length === 1 ? '' : 's'}`}
          </Badge>
        </div>

        {onSearch ? (
          <SlidingTabs
            value={view}
            onChange={setView}
            tabs={[
              { id: 'documents', label: isFr ? 'Documents' : 'Documents' },
              { id: 'search', label: isFr ? 'Recherche' : 'Search' },
            ]}
          />
        ) : null}
      </div>

      {error ? (
        <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {bases.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/70 px-4 py-6 text-center">
          <BookOpen className="size-4 text-muted-foreground" aria-hidden />
          <p className="text-xs text-muted-foreground">
            {isFr
              ? 'Aucune base de connaissances configurée.'
              : 'No knowledge bases available.'}
          </p>
        </div>
      ) : view === 'documents' ? (
        <div className="flex flex-col gap-3">
          {(onUploadFile || onAddUrl) ? (
            <div className="flex flex-wrap items-center gap-2">
              {onUploadFile ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (!file) return
                      event.target.value = ''
                      void onUploadFile(file)
                    }}
                  />
                  <Button
                    variant="secondary"
                    size="xs"
                    loading={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload aria-hidden />
                    <span>{isFr ? 'Importer un fichier' : 'Upload file'}</span>
                  </Button>
                </>
              ) : null}

              {onAddUrl ? (
                <form
                  className="flex min-w-0 flex-1 items-center gap-1.5"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const trimmed = urlDraft.trim()
                    if (!trimmed) return
                    void Promise.resolve(onAddUrl(trimmed)).then(() => {
                      setUrlDraft('')
                    })
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <Input
                      type="url"
                      value={urlDraft}
                      onChange={(event) => setUrlDraft(event.target.value)}
                      placeholder={isFr ? 'https://docs.example.com/...' : 'https://docs.example.com/...'}
                      aria-label={isFr ? 'Indexer une URL' : 'Index web URL'}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="outline"
                    size="xs"
                    loading={uploading}
                    disabled={!urlDraft.trim()}
                  >
                    <Globe aria-hidden />
                    <span>{isFr ? 'Indexer URL' : 'Index URL'}</span>
                  </Button>
                </form>
              ) : null}
            </div>
          ) : null}

          {documents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-xs text-muted-foreground">
              {isFr
                ? 'Aucun document indexé dans cette base.'
                : 'No documents indexed in this base yet.'}
            </div>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {documents.map((doc) => {
                const formattedSize = formatByteSize(doc.size)
                return (
                  <li
                    key={doc.id}
                    data-slot="knowledge-document"
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {doc.url ? (
                        <Globe className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      ) : (
                        <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-xs font-medium text-foreground">
                          {doc.name || doc.url || doc.id}
                        </span>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          {doc.status ? <span>{doc.status}</span> : null}
                          {formattedSize ? <span>{formattedSize}</span> : null}
                          {doc.folder ? <span>{`/${doc.folder}`}</span> : null}
                        </div>
                      </div>
                    </div>

                    {onDeleteDocument ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        loading={deletingId === doc.id}
                        aria-label={isFr ? 'Supprimer le document' : 'Delete document'}
                        onClick={() => {
                          void onDeleteDocument(doc.id)
                        }}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <form
            className="flex items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault()
              const trimmed = queryDraft.trim()
              if (!trimmed || !onSearch) return
              void onSearch(trimmed)
            }}
          >
            <div className="min-w-0 flex-1">
              <Input
                value={queryDraft}
                onChange={(event) => setQueryDraft(event.target.value)}
                placeholder={
                  isFr
                    ? 'Tester une requête sémantique...'
                    : 'Run a semantic search query...'
                }
                aria-label={isFr ? 'Requête sémantique' : 'Semantic query'}
              />
            </div>
            <Button
              type="submit"
              size="xs"
              loading={searching}
              disabled={!queryDraft.trim()}
            >
              <Search aria-hidden />
              <span>{isFr ? 'Chercher' : 'Search'}</span>
            </Button>
          </form>

          {searchHits.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {isFr
                ? 'Saisissez une question pour prévisualiser les extraits pertinents.'
                : 'Enter a query to preview retrieved knowledge passages.'}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {searchHits.map((hit) => (
                <li
                  key={hit.id}
                  data-slot="knowledge-hit"
                  className="flex flex-col gap-1 rounded-xl border border-border/70 bg-muted/30 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-foreground">
                      {hit.source || hit.id}
                    </span>
                    {typeof hit.score === 'number' ? (
                      <Badge variant="outline" size="sm">
                        {`${Math.round(hit.score * 100)}%`}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                    {hit.text}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
