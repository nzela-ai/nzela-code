'use client'

import { useState } from 'react'
import {
  BrainCircuit,
  ExternalLink,
  Globe,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { TideSnippetsPanel } from '@/components/tidert/tide-snippets'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import { Textarea } from '@/components/ui/textarea'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { normalizeLocalPreviewUrl, openExternalUrl } from '@/lib/tidert/url'
import type { TidePreviewRecord, TideUserSkill } from '@/lib/tidert/types'
import { cn } from '@/lib/utils'

function sanitizeSkillSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^\/+/, '')
    .replaceAll(/[^a-z0-9-]/g, '-')
    .replaceAll(/-+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 64)
}

/**
 * Top-bar studio popover wired onto TideRT `/v1`:
 * - Custom User Skills CRUD (`GET / PUT / DELETE /v1/agents/{agent}/skills/{skill}`)
 * - Built-in manifest `/slash_commands` reference
 * - Optional Prompt Snippets (`GET / PUT / DELETE /v1/agents/{agent}/snippets/{id}`)
 */
export function TideSkillsPopover({
  store,
  locale,
  showSnippets = true,
}: {
  store?: TideRuntimeStore
  locale?: string
  showSnippets?: boolean
}) {
  const {
    state,
    loadUserSkills,
    getUserSkill,
    saveUserSkill,
    deleteUserSkill,
    loadSnippets,
  } = useTideRuntime(store)

  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'skills' | 'snippets'>('skills')
  const [editingOpen, setEditingOpen] = useState(false)
  const [skillName, setSkillName] = useState('')
  const [skillDescription, setSkillDescription] = useState('')
  const [skillInstructions, setSkillInstructions] = useState('')
  const [savingSkill, setSavingSkill] = useState(false)
  const [deletingName, setDeletingName] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const isFr = locale?.startsWith('fr') ?? false
  const supportsUserSkills = state.agentInterface?.features?.user_skills !== false
  const builtInCommands = state.agentInterface?.slash_commands ?? []

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) return
    if (supportsUserSkills) {
      void loadUserSkills()
    }
    if (showSnippets) {
      void loadSnippets()
    }
  }

  const resetSkillForm = () => {
    setSkillName('')
    setSkillDescription('')
    setSkillInstructions('')
    setFormError(null)
    setEditingOpen(false)
  }

  const handleEditSkill = async (sk: TideUserSkill) => {
    setFormError(null)
    setSkillName(sk.name)
    setSkillDescription(sk.description ?? '')
    setSkillInstructions(sk.instructions ?? '')
    setEditingOpen(true)
    if (!sk.instructions) {
      try {
        const full = await getUserSkill(sk.name)
        if (full?.instructions) {
          setSkillInstructions(full.instructions)
        }
      } catch {
        // Keep summary fields if full fetch fails
      }
    }
  }

  const handleSaveSkill = async () => {
    const slug = sanitizeSkillSlug(skillName).replace(/-+$/, '')
    if (!slug) {
      setFormError(isFr ? 'Nom requis (a-z, 0-9, -).' : 'Skill slug required (a-z, 0-9, -).')
      return
    }
    if (!skillDescription.trim()) {
      setFormError(
        isFr
          ? 'Décrivez quand l’agent doit utiliser ce skill.'
          : 'Describe when the agent should use this skill.',
      )
      return
    }
    if (!skillInstructions.trim()) {
      setFormError(
        isFr ? 'Les instructions du skill sont requises.' : 'Skill instructions are required.',
      )
      return
    }

    setSavingSkill(true)
    setFormError(null)
    try {
      await saveUserSkill(slug, {
        description: skillDescription.trim().slice(0, 300),
        instructions: skillInstructions.trim(),
      })
      resetSkillForm()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save skill')
    } finally {
      setSavingSkill(false)
    }
  }

  const handleDeleteSkill = async (name: string) => {
    setDeletingName(name)
    try {
      await deleteUserSkill(name)
    } finally {
      setDeletingName(null)
    }
  }

  const totalBadgeCount =
    state.userSkills.length + (showSnippets ? state.snippets.length : 0)
  const activeTab = showSnippets ? tab : 'skills'

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label="Skills"
            title={
              isFr
                ? 'Skills personnalisés et commandes /'
                : 'Custom skills and / commands'
            }
          />
        }
      >
        <Sparkles aria-hidden />
        <span className="hidden sm:inline">Skills</span>
        {totalBadgeCount > 0 ? (
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {String(totalBadgeCount)}
          </span>
        ) : null}
      </PopoverTrigger>

      <PopoverContent align="end" className="w-88 sm:w-96">
        <div data-slot="tide-skills-popover" className="flex w-full flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <PopoverHeader>
              <PopoverTitle>Skills</PopoverTitle>
            </PopoverHeader>
            {showSnippets ? (
              <SlidingTabs
                value={activeTab}
                onChange={setTab}
                tabs={[
                  {
                    id: 'skills',
                    label:
                      state.userSkills.length > 0
                        ? `Skills (${String(state.userSkills.length)})`
                        : 'Skills',
                  },
                  {
                    id: 'snippets',
                    label:
                      state.snippets.length > 0
                        ? `Snippets (${String(state.snippets.length)})`
                        : 'Snippets',
                  },
                ]}
              />
            ) : null}
          </div>

          {activeTab === 'skills' ? (
            <div className="flex flex-col gap-2.5">
              {supportsUserSkills ? (
                editingOpen ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-foreground">
                        {isFr ? 'Configurer un skill /commande' : 'Configure custom /skill'}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={isFr ? 'Fermer' : 'Close'}
                        onClick={resetSkillForm}
                      >
                        <X aria-hidden />
                      </Button>
                    </div>
                    <Input
                      value={skillName}
                      onChange={(event) => setSkillName(sanitizeSkillSlug(event.target.value))}
                      placeholder={isFr ? 'nom-du-skill (ex. audit-sec)' : 'skill-slug (e.g. sec-audit)'}
                      aria-label={isFr ? 'Nom du skill' : 'Skill name'}
                    />
                    <Input
                      value={skillDescription}
                      onChange={(event) => setSkillDescription(event.target.value)}
                      placeholder={
                        isFr
                          ? 'Quand utiliser ce skill (requis)...'
                          : 'When the agent should use this skill (required)...'
                      }
                      aria-label={isFr ? 'Description du skill' : 'Skill description'}
                    />
                    <Textarea
                      value={skillInstructions}
                      onChange={(event) => setSkillInstructions(event.target.value)}
                      placeholder={
                        isFr
                          ? 'Instructions injectées lorsque /nom-du-skill est invoqué...'
                          : 'Instructions injected when /skill-slug is invoked...'
                      }
                      aria-label={isFr ? 'Instructions du skill' : 'Skill instructions'}
                      className="min-h-24"
                    />
                    {formError ? (
                      <p className="text-xs text-destructive">{formError}</p>
                    ) : null}
                    <div className="flex items-center justify-end gap-1.5">
                      <Button variant="ghost" size="xs" onClick={resetSkillForm}>
                        <span>{isFr ? 'Annuler' : 'Cancel'}</span>
                      </Button>
                      <Button
                        size="xs"
                        loading={savingSkill}
                        onClick={() => void handleSaveSkill()}
                      >
                        <span>{isFr ? 'Enregistrer' : 'Save skill'}</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {isFr
                        ? 'Invoquez avec / dans la saisie'
                        : 'Invoke with / inside the composer'}
                    </span>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        resetSkillForm()
                        setEditingOpen(true)
                      }}
                    >
                      <Plus aria-hidden />
                      <span>{isFr ? 'Nouveau skill' : 'New skill'}</span>
                    </Button>
                  </div>
                )
              ) : null}

              <ScrollArea className="max-h-72">
                <div className="flex flex-col gap-2 pr-1">
                  {state.userSkills.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                        {isFr ? 'Skills personnels' : 'Custom skills'}
                      </span>
                      {state.userSkills.map((sk) => (
                        <div
                          key={sk.name}
                          data-slot="user-skill-row"
                          className="flex items-start justify-between gap-2 rounded-xl border border-border/75 bg-card p-2.5"
                        >
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <code className="text-xs font-semibold text-foreground">
                              {`/${sk.name}`}
                            </code>
                            <span className="line-clamp-2 text-xs text-muted-foreground">
                              {sk.description}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-label={isFr ? 'Modifier ce skill' : 'Edit skill'}
                              onClick={() => void handleEditSkill(sk)}
                            >
                              <Pencil aria-hidden />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              loading={deletingName === sk.name}
                              aria-label={isFr ? 'Supprimer ce skill' : 'Delete skill'}
                              onClick={() => void handleDeleteSkill(sk.name)}
                            >
                              <Trash2 aria-hidden />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : supportsUserSkills && !editingOpen ? (
                    <div className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                      {isFr
                        ? 'Aucun skill personnalisé pour le moment. Créez des commandes / réutilisables.'
                        : 'No custom skills yet. Create reusable / slash instructions for this agent.'}
                    </div>
                  ) : null}

                  {builtInCommands.length > 0 ? (
                    <div className="flex flex-col gap-1.5 pt-1">
                      <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                        {isFr ? 'Commandes intégrées' : 'Built-in commands'}
                      </span>
                      {builtInCommands.map((cmd) => (
                        <div
                          key={cmd.command}
                          className="flex items-start justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs"
                        >
                          <code className="shrink-0 font-semibold text-foreground">
                            {cmd.command.startsWith('/') ? cmd.command : `/${cmd.command}`}
                          </code>
                          <span className="line-clamp-2 text-right text-muted-foreground">
                            {cmd.description ?? cmd.template ?? ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </ScrollArea>
            </div>
          ) : (
            <ScrollArea className="max-h-80">
              <div className="pr-1">
                <TideSnippetsPanel
                  store={store}
                  locale={locale}
                  sendOnSelect
                  onSelectSnippet={() => setOpen(false)}
                />
              </div>
            </ScrollArea>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export const TideSkillsAndMemoryPopover = TideSkillsPopover

/**
 * Standalone conversation working-memory & pinned-messages inspector wired onto
 * `GET /v1/conversations/{id}/memory` and `GET / POST /v1/conversations/{id}/pins`.
 */
export function TideMemoryPanel({
  store,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  locale?: string
  className?: string
}) {
  const {
    state,
    loadConversationMemory,
    loadPins,
    togglePinMessage,
  } = useTideRuntime(store)
  const [loadingMemory, setLoadingMemory] = useState(false)
  const isFr = locale?.startsWith('fr') ?? false
  const memoryEntries = state.memory ? Object.entries(state.memory.entries ?? {}) : []
  const memoryFacts = state.memory?.facts ?? []

  if (!state.conversationId) {
    return (
      <div
        data-slot="tide-memory-panel-empty"
        className={cn(
          'rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground',
          className,
        )}
      >
        {isFr
          ? 'Ouvrez une conversation pour inspecter sa mémoire et ses messages épinglés.'
          : 'Open a conversation to inspect its working memory and pinned messages.'}
      </div>
    )
  }

  return (
    <div data-slot="tide-memory-panel" className={cn('flex flex-col gap-2.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <BrainCircuit className="size-3.5 text-info" aria-hidden />
          <span>
            {isFr ? 'État mémoire de la session' : 'Session working memory'}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          loading={loadingMemory}
          aria-label={isFr ? 'Actualiser la mémoire' : 'Refresh memory'}
          onClick={() => {
            if (!state.conversationId) return
            setLoadingMemory(true)
            void Promise.all([
              loadConversationMemory(state.conversationId),
              loadPins(state.conversationId),
            ]).finally(() => setLoadingMemory(false))
          }}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>

      <ScrollArea className="max-h-72">
        <div className="flex flex-col gap-2.5 pr-1">
          {state.memory?.goal || state.goal ? (
            <div className="flex flex-col gap-1 rounded-xl border border-border/75 bg-muted/35 p-2.5 text-xs">
              <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {isFr ? 'Objectif courant' : 'Current goal'}
              </span>
              <span className="text-foreground">
                {state.memory?.goal || state.goal}
              </span>
            </div>
          ) : null}

          {memoryFacts.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {isFr ? 'Faits retenus' : 'Learned facts'}
              </span>
              {memoryFacts.map((fact) => (
                <div
                  key={fact}
                  className="rounded-lg bg-muted/45 px-2.5 py-1.5 text-xs text-foreground"
                >
                  {fact}
                </div>
              ))}
            </div>
          ) : null}

          {memoryEntries.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {isFr ? 'Clés mémoire' : 'Memory entries'}
              </span>
              {memoryEntries.map(([key, val]) => (
                <div
                  key={key}
                  className="flex flex-col gap-0.5 rounded-lg border border-border/60 bg-card px-2.5 py-1.5 text-xs"
                >
                  <code className="font-semibold text-foreground">{key}</code>
                  <span className="line-clamp-3 text-muted-foreground">{val}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {isFr
                ? `Messages épinglés (${String(state.pins.length)})`
                : `Pinned messages (${String(state.pins.length)})`}
            </span>
            {state.pins.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border px-2.5 py-3 text-center text-xs text-muted-foreground">
                {isFr
                  ? 'Épinglez une réponse importante depuis les actions sous un message.'
                  : 'Pin important responses using the pin action beneath any reply.'}
              </div>
            ) : (
              state.pins.map((pin) => (
                <div
                  key={pin.message_id}
                  data-slot="pinned-message-row"
                  className="flex items-start justify-between gap-2 rounded-xl border border-border/75 bg-card p-2.5 text-xs"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-1.5">
                    <Pin className="mt-0.5 size-3 shrink-0 text-info" aria-hidden />
                    <span className="line-clamp-3 text-foreground">
                      {pin.text || pin.message_id}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={isFr ? 'Retirer l’épingle' : 'Unpin'}
                    onClick={() =>
                      void togglePinMessage({
                        messageId: pin.message_id,
                        text: pin.text,
                        author: pin.author,
                        messageTs: pin.message_ts,
                      })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}

/**
 * Live web preview studio panel wired onto TideRT `preview.updated` SSE events
 * and `GET /v1/conversations/{id}` (`previews`).
 */
export function TidePreviewPanel({
  store,
  locale,
  selectedPreviewId,
  onSelectPreview,
  className,
}: {
  store?: TideRuntimeStore
  locale?: string
  selectedPreviewId?: string | null
  onSelectPreview?: (id: string) => void
  className?: string
}) {
  const { state } = useTideRuntime(store)
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)
  const isFr = locale?.startsWith('fr') ?? false

  const effectiveSelectedId = selectedPreviewId ?? internalSelectedId
  const handleSelectId = (nextId: string) => {
    setInternalSelectedId(nextId)
    onSelectPreview?.(nextId)
  }

  const list: TidePreviewRecord[] = Object.values(state.previews)
  const active =
    list.find((item) => item.id === effectiveSelectedId) ?? list[0] ?? null
  const activeUrl = active?.url ? normalizeLocalPreviewUrl(active.url) : ''

  if (!active) {
    return (
      <div
        data-slot="preview-panel-empty"
        className={cn(
          'flex h-full min-h-48 flex-col items-center justify-center gap-2 px-4 py-12 text-center',
          className,
        )}
      >
        <div className="grid size-9 place-items-center rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-border/50">
          <Globe className="size-4" aria-hidden />
        </div>
        <p className="text-xs font-medium text-foreground/85">
          {isFr ? 'Aucun aperçu web actif' : 'No active live preview'}
        </p>
        <p className="max-w-56 text-xs leading-relaxed text-muted-foreground">
          {isFr
            ? 'Les URLs émises via preview.updated s’ouvrent ici automatiquement.'
            : 'URLs emitted via preview.updated open here automatically.'}
        </p>
      </div>
    )
  }

  return (
    <div
      data-slot="preview-panel"
      className={cn('flex h-full min-h-72 flex-col gap-2', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-2.5 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {list.length > 1 ? (
            <SlidingTabs
              value={active.id}
              onChange={handleSelectId}
              tabs={list.map((item) => ({ id: item.id, label: item.id }))}
            />
          ) : null}
          <Badge variant="blue" size="sm">
            {active.status ?? 'live'}
          </Badge>
          <span className="truncate font-mono text-xs text-foreground">
            {activeUrl || active.id}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={isFr ? 'Recharger l’aperçu' : 'Reload preview'}
            title={isFr ? 'Recharger l’aperçu' : 'Reload preview'}
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RefreshCw aria-hidden />
          </Button>
          {activeUrl ? (
            <Button
              variant="ghost"
              size="xs"
              title={isFr ? 'Ouvrir dans le navigateur' : 'Open in system browser'}
              onClick={() => {
                void openExternalUrl(activeUrl)
              }}
            >
              <span>{isFr ? 'Ouvrir' : 'Open'}</span>
              <ExternalLink aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>

      {activeUrl ? (
        <iframe
          key={`${active.id}-${String(reloadNonce)}`}
          src={activeUrl}
          title={`Preview ${active.id}`}
          sandbox="allow-scripts allow-forms allow-same-origin allow-modals allow-popups allow-downloads"
          className="min-h-0 flex-1 w-full rounded-xl border border-border bg-background"
        />
      ) : null}
    </div>
  )
}
