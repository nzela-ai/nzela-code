'use client'

import { useCallback, useEffect, useState } from 'react'
import { BookOpen } from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Button } from '@/components/ui/button'
import {
  KnowledgeManager,
  type KnowledgeDocumentItem,
  type KnowledgeSearchHit,
} from '@/components/ui/knowledge-manager'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { TideRuntimeStore } from '@/lib/tidert/client'

/**
 * Connected RAG knowledge base & document manager wired directly onto TideRT `/v1`:
 * - `GET /v1/knowledge`
 * - `GET /v1/knowledge/{kb}/documents`
 * - `POST /v1/files` + `POST /v1/knowledge/{kb}/documents`
 * - `DELETE /v1/knowledge/{kb}/documents/{document}`
 * - `POST /v1/knowledge/{kb}/search`
 */
export function TideKnowledgePanel({
  store,
  knowledgeBaseId,
  folder,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  knowledgeBaseId?: string
  folder?: string
  locale?: string
  className?: string
}) {
  const {
    state,
    loadKnowledgeBases,
    listKnowledgeDocuments,
    uploadKnowledgeFile,
    addKnowledgeUrl,
    deleteKnowledgeDocument,
    searchKnowledge,
  } = useTideRuntime(store)

  const [selectedKb, setSelectedKb] = useState<string | null>(knowledgeBaseId ?? null)
  const [documents, setDocuments] = useState<KnowledgeDocumentItem[]>([])
  const [searchHits, setSearchHits] = useState<KnowledgeSearchHit[]>([])
  const [uploading, setUploading] = useState(false)
  const [searching, setSearching] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const activeKb = knowledgeBaseId ?? selectedKb ?? state.knowledgeBases[0]?.id ?? null

  const refreshDocuments = useCallback(
    async (kbId: string) => {
      try {
        const docs = await listKnowledgeDocuments(kbId)
        setDocuments(
          docs.map((doc) => ({
            id: doc.id,
            name: doc.name,
            status: doc.status,
            size: doc.size,
            url: doc.url,
            folder: doc.folder,
            createdAt: doc.created_at,
          })),
        )
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load documents')
      }
    },
    [listKnowledgeDocuments],
  )

  useEffect(() => {
    void loadKnowledgeBases()
  }, [loadKnowledgeBases])

  useEffect(() => {
    if (!activeKb) return
    let cancelled = false
    void listKnowledgeDocuments(activeKb)
      .then((docs) => {
        if (cancelled) return
        setDocuments(
          docs.map((doc) => ({
            id: doc.id,
            name: doc.name,
            status: doc.status,
            size: doc.size,
            url: doc.url,
            folder: doc.folder,
            createdAt: doc.created_at,
          })),
        )
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load documents')
        }
      })
    return () => {
      cancelled = true
    }
  }, [activeKb, listKnowledgeDocuments])

  return (
    <KnowledgeManager
      bases={state.knowledgeBases.map((kb) => ({
        id: kb.id,
        name: kb.name,
        createdAt: kb.created_at,
      }))}
      selectedBaseId={activeKb}
      onSelectBase={(nextId) => {
        setSelectedKb(nextId)
        setSearchHits([])
      }}
      documents={documents}
      searchHits={searchHits}
      uploading={uploading}
      searching={searching}
      deletingId={deletingId}
      error={error}
      locale={locale}
      className={className}
      onUploadFile={async (file) => {
        if (!activeKb) return
        setUploading(true)
        setError(null)
        try {
          await uploadKnowledgeFile(activeKb, file, folder)
          await refreshDocuments(activeKb)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Upload failed')
        } finally {
          setUploading(false)
        }
      }}
      onAddUrl={async (url) => {
        if (!activeKb) return
        setUploading(true)
        setError(null)
        try {
          await addKnowledgeUrl(activeKb, url, folder)
          await refreshDocuments(activeKb)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'URL indexing failed')
        } finally {
          setUploading(false)
        }
      }}
      onDeleteDocument={async (documentId) => {
        if (!activeKb) return
        setDeletingId(documentId)
        setError(null)
        try {
          await deleteKnowledgeDocument(activeKb, documentId)
          setDocuments((prev) => prev.filter((item) => item.id !== documentId))
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Delete failed')
        } finally {
          setDeletingId(null)
        }
      }}
      onSearch={async (query) => {
        if (!activeKb) return
        setSearching(true)
        setError(null)
        try {
          const hits = await searchKnowledge(activeKb, query)
          setSearchHits(hits)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Search failed')
        } finally {
          setSearching(false)
        }
      }}
    />
  )
}

/**
 * Compact popover wrapper around `<TideKnowledgePanel />`.
 */
export function TideKnowledgePopover({
  store,
  knowledgeBaseId,
  locale,
}: {
  store?: TideRuntimeStore
  knowledgeBaseId?: string
  locale?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const label = isFr ? 'Connaissances' : 'Knowledge'

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="xs" aria-label={label}>
            <BookOpen aria-hidden />
            <span className="hidden md:inline">{label}</span>
          </Button>
        }
      />
      <PopoverContent align="end" className="w-92 sm:w-104">
        <TideKnowledgePanel
          store={store}
          knowledgeBaseId={knowledgeBaseId}
          locale={locale}
        />
      </PopoverContent>
    </Popover>
  )
}
