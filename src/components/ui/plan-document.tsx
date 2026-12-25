'use client'

import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  CheckCircle2,
  Columns2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  ListTree,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  RotateCcw,
  Send,
  X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { extractMarkdownHeadings, Markdown } from '@/components/ui/markdown'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  type PlanDocumentEntry,
  type PlanDocumentStatus,
  type PlanDocumentStep,
  serializePlanStepsToMarkdown,
} from '@/lib/plan-markdown'
import { cn } from '@/lib/utils'

export {
  type PlanDocumentEntry,
  type PlanDocumentStatus,
  type PlanDocumentStep,
  serializePlanStepsToMarkdown,
}

function resolvePlanMarkdown(plan: PlanDocumentEntry): string {
  const base = plan.editedContent?.trim() || plan.content.trim()
  if (base) return base
  if (plan.steps && plan.steps.length > 0) {
    return serializePlanStepsToMarkdown(plan.title, plan.steps)
  }
  return ''
}

function extractPlanPreviewLine(markdown: string, steps?: PlanDocumentStep[]): string {
  if (steps && steps.length > 0) {
    return steps
      .slice(0, 2)
      .map((s, idx) => `${String(idx + 1)}. ${s.title}`)
      .join(' · ')
  }
  const lines = markdown
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        Boolean(l) &&
        !l.startsWith('```') &&
        !l.startsWith('|') &&
        !l.startsWith('> [!') &&
        !l.startsWith('---'),
    )
    .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*+]\s+/, '').trim())
    .filter(Boolean)
  const preview = lines.slice(0, 2).join(' · ')
  return preview.length > 140 ? `${preview.slice(0, 139)}…` : preview
}

function planStatusMeta(
  status: PlanDocumentStatus,
  isFr: boolean,
): {
  label: string
  variant: 'blue' | 'green' | 'amber' | 'outline'
} {
  switch (status) {
    case 'pending':
      return {
        label: isFr ? 'À valider' : 'Review required',
        variant: 'blue',
      }
    case 'edited_approved':
      return {
        label: isFr ? 'Modifié & approuvé' : 'Edited & approved',
        variant: 'green',
      }
    case 'approved':
      return {
        label: isFr ? 'Approuvé' : 'Approved',
        variant: 'green',
      }
    case 'changes_requested':
      return {
        label: isFr ? 'Modifications demandées' : 'Changes requested',
        variant: 'amber',
      }
    case 'superseded':
      return {
        label: isFr ? 'Version remplacée' : 'Superseded',
        variant: 'outline',
      }
    case 'cancelled':
    default:
      return {
        label: isFr ? 'Interrompu' : 'Cancelled',
        variant: 'outline',
      }
  }
}

function slugifyPlanFile(title: string, version: number): string {
  const clean = title
    .toLowerCase()
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42)
  return `${clean || 'implementation-plan'}-v${String(version)}.md`
}

/**
 * Compact inline chat artifact card representing one submitted plan (`Plan #1`, `Plan #2`, ...).
 * - Pairs with `<PlanDocumentViewer />` in multi-pane IDEs via `onOpenPlan`, OR
 * - Expands inline with full Markdown preview, diagrams, tables, and in-place editing in 1-column chat apps.
 */
export function PlanArtifactCard({
  plan,
  totalPlans = 1,
  onApprove,
  onRequestChanges,
  onOpenPlan,
  busy = false,
  defaultApproveLabel,
  locale,
  className,
}: {
  plan: PlanDocumentEntry
  totalPlans?: number
  onApprove?: (planId: string, editedContent?: string) => void | Promise<void>
  onRequestChanges?: (planId: string, feedback: string) => void | Promise<void>
  onOpenPlan?: (planId: string) => void
  busy?: boolean
  defaultApproveLabel?: string
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const fullMarkdown = useMemo(() => resolvePlanMarkdown(plan), [plan])
  const previewText = useMemo(
    () => extractPlanPreviewLine(fullMarkdown, plan.steps),
    [fullMarkdown, plan.steps],
  )

  const [inlineExpanded, setInlineExpanded] = useState(false)
  const [inlineEditing, setInlineEditing] = useState(false)
  const [draftMarkdown, setDraftMarkdown] = useState(fullMarkdown)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [feedbackText, setFeedbackText] = useState('')

  const statusInfo = planStatusMeta(plan.status, isFr)
  const isPending = plan.status === 'pending'
  const approveText =
    plan.approveLabel ||
    defaultApproveLabel ||
    (isFr ? 'Approuver & Build' : 'Approve & Build')
  const denyText =
    plan.denyLabel || (isFr ? 'Demander des changements' : 'Request changes')

  const handleApproveClick = () => {
    if (!onApprove || !isPending) return
    const trimmedDraft = draftMarkdown.trim()
    const wasEdited =
      inlineEditing &&
      trimmedDraft.length > 0 &&
      trimmedDraft !== fullMarkdown.trim()
    void onApprove(plan.id, wasEdited ? draftMarkdown : undefined)
  }

  return (
    <div
      data-slot="plan-artifact-card"
      data-plan-id={plan.id}
      data-plan-status={plan.status}
      className={cn(
        'flex w-full flex-col gap-2.5 rounded-xl border border-border/80 bg-card/95 p-3 text-card-foreground shadow-2xs',
        isPending && 'ring-1 ring-info/30',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-info/12 text-info">
            <FileText className="size-3.25" aria-hidden />
          </span>

          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground tabular-nums">
                {totalPlans > 1 ? `Plan #${String(plan.version)}` : 'Plan'}
              </span>
              <span className="truncate text-xs font-semibold text-foreground">
                {plan.title ||
                  (isFr ? 'Plan d’implémentation' : 'Implementation plan')}
              </span>
            </div>

            {previewText && !inlineExpanded ? (
              <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                {previewText}
              </p>
            ) : null}
          </div>
        </div>

        <Badge variant={statusInfo.variant} size="sm">
          {statusInfo.label}
        </Badge>
      </div>

      {plan.status === 'changes_requested' && plan.feedback ? (
        <div className="rounded-lg bg-muted/55 px-2.5 py-1.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">
            {isFr ? 'Ajustement demandé : ' : 'Requested changes: '}
          </span>
          <span>{plan.feedback}</span>
        </div>
      ) : null}

      {inlineExpanded ? (
        <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-background/60 p-3">
          {isPending ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  if (!inlineEditing) setDraftMarkdown(fullMarkdown)
                  setInlineEditing((prev) => !prev)
                }}
              >
                {inlineEditing ? <Eye aria-hidden /> : <Edit3 aria-hidden />}
                <span>
                  {inlineEditing
                    ? isFr
                      ? 'Aperçu'
                      : 'Preview'
                    : isFr
                      ? 'Éditer le Markdown'
                      : 'Edit Markdown'}
                </span>
              </Button>
            </div>
          ) : null}

          {inlineEditing && isPending ? (
            <Textarea
              rows={9}
              variant="code"
              value={draftMarkdown}
              onChange={(event) => setDraftMarkdown(event.target.value)}
              aria-label={isFr ? 'Contenu Markdown du plan' : 'Plan Markdown content'}
            />
          ) : (
            <div className="max-h-96 overflow-y-auto pr-1 text-xs">
              <Markdown content={fullMarkdown} size="compact" />
            </div>
          )}
        </div>
      ) : null}

      {isPending && feedbackOpen && onRequestChanges ? (
        <form
          className="flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            const msg = feedbackText.trim()
            if (!msg) return
            void Promise.resolve(onRequestChanges(plan.id, msg)).then(() => {
              setFeedbackText('')
              setFeedbackOpen(false)
            })
          }}
        >
          <div className="min-w-0 flex-1">
            <Input
              autoFocus
              value={feedbackText}
              onChange={(event) => setFeedbackText(event.target.value)}
              placeholder={
                isFr
                  ? 'Précisez ce qu’il faut modifier dans ce plan...'
                  : 'Describe what should be changed in this plan...'
              }
              aria-label={isFr ? 'Modifications demandées' : 'Requested plan changes'}
            />
          </div>
          <Button
            type="submit"
            size="xs"
            variant="secondary"
            loading={busy}
            disabled={!feedbackText.trim()}
          >
            <Send aria-hidden />
            <span>{isFr ? 'Envoyer' : 'Send'}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={isFr ? 'Fermer' : 'Close'}
            onClick={() => setFeedbackOpen(false)}
          >
            <X aria-hidden />
          </Button>
        </form>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {onOpenPlan ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onOpenPlan(plan.id)}
            >
              <ExternalLink aria-hidden />
              <span>{isFr ? 'Ouvrir le plan' : 'Open plan'}</span>
            </Button>
          ) : fullMarkdown ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setInlineExpanded((prev) => !prev)}
            >
              <FileText aria-hidden />
              <span>
                {inlineExpanded
                  ? isFr
                    ? 'Masquer le détail'
                    : 'Hide details'
                  : isFr
                    ? 'Voir le plan complet'
                    : 'View full plan'}
              </span>
            </Button>
          ) : null}
        </div>

        {isPending ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {onRequestChanges ? (
              <Button
                variant="ghost"
                size="xs"
                disabled={busy}
                onClick={() => setFeedbackOpen((prev) => !prev)}
              >
                <MessageSquarePlus aria-hidden />
                <span>{denyText}</span>
              </Button>
            ) : null}

            {onApprove ? (
              <Button
                size="xs"
                loading={busy}
                onClick={handleApproveClick}
              >
                <CheckCircle2 aria-hidden />
                <span>{approveText}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

type StudioEditorMode = 'preview' | 'split' | 'edit'

/**
 * Full-height Markdown Plan & Artifact Studio panel supporting:
 * - Multi-plan session history (`Plan #1`, `Plan #2`, ...)
 * - Graphical Mermaid diagrams, SVG graphics, JSON data charts, GFM tables, callouts, and diffs
 * - Interactive section outline jump bar
 * - Fullscreen Split-View Studio modal (`Preview` | `Split` | `Edit`)
 * - In-place Markdown editing before approval, `.md` export, and revision feedback
 */
export function PlanDocumentViewer({
  plans,
  selectedPlanId,
  onSelectPlan,
  onApprove,
  onRequestChanges,
  busyPlanId,
  defaultApproveLabel,
  emptyLabel,
  locale,
  className,
}: {
  plans: readonly PlanDocumentEntry[]
  selectedPlanId?: string | null
  onSelectPlan?: (planId: string) => void
  onApprove?: (planId: string, editedContent?: string) => void | Promise<void>
  onRequestChanges?: (planId: string, feedback: string) => void | Promise<void>
  busyPlanId?: string | null
  defaultApproveLabel?: string
  emptyLabel?: string
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false

  const fallbackPlan = useMemo(() => {
    for (let i = plans.length - 1; i >= 0; i -= 1) {
      if (plans[i]?.status === 'pending') return plans[i]!
    }
    return plans.at(-1) ?? null
  }, [plans])

  const activePlan = useMemo(
    () =>
      (selectedPlanId
        ? plans.find((entry) => entry.id === selectedPlanId)
        : null) ?? fallbackPlan,
    [fallbackPlan, plans, selectedPlanId],
  )

  const [editState, setEditState] = useState<{
    planId: string
    editing: boolean
    draft: string
  } | null>(null)
  const [studioOpen, setStudioOpen] = useState(false)
  const [modalMode, setModalMode] = useState<StudioEditorMode>('preview')
  const [copied, setCopied] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [feedbackDraft, setFeedbackDraft] = useState('')

  if (plans.length === 0 && editState !== null) {
    setEditState(null)
  }

  const baseMarkdown = activePlan ? resolvePlanMarkdown(activePlan) : ''
  const currentDraft =
    activePlan && editState?.planId === activePlan.id
      ? editState.draft
      : baseMarkdown

  const outlineHeadings = useMemo(
    () =>
      extractMarkdownHeadings(currentDraft).filter(
        (h) => h.level <= 3 && h.text.length > 0,
      ),
    [currentDraft],
  )

  if (!activePlan) {
    return (
      <div
        data-slot="plan-viewer-empty"
        className={cn(
          'flex h-full min-h-48 flex-col items-center justify-center gap-2 px-4 py-12 text-center',
          className,
        )}
      >
        <div className="grid size-8 place-items-center rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-border/50">
          <FileText className="size-3.5" aria-hidden />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium text-foreground/85">
            {isFr ? 'Aucun plan soumis' : 'No plan submitted yet'}
          </p>
          <p className="max-w-56 text-xs leading-relaxed text-muted-foreground">
            {emptyLabel ??
              (isFr
                ? 'Passez en mode Plan ou demandez un plan d’architecture pour le consulter et l’éditer ici.'
                : 'Switch to Plan mode or ask for an implementation plan to review and edit it here.')}
          </p>
        </div>
      </div>
    )
  }

  const isPending = activePlan.status === 'pending'
  const isEditing =
    isPending && editState?.planId === activePlan.id && editState.editing
  const isDirty =
    editState?.planId === activePlan.id &&
    editState.draft.trim().length > 0 &&
    editState.draft.trim() !== baseMarkdown.trim()

  const statusInfo = planStatusMeta(activePlan.status, isFr)
  const latestPlan = plans.at(-1) ?? activePlan
  const isBusy = busyPlanId === activePlan.id
  const approveText =
    activePlan.approveLabel ||
    defaultApproveLabel ||
    (isFr ? 'Approuver & Build' : 'Approve & Build')
  const denyText =
    activePlan.denyLabel || (isFr ? 'Ajuster' : 'Request changes')

  const handleCopy = () => {
    const text = isDirty ? currentDraft : baseMarkdown
    if (!text || typeof navigator === 'undefined' || !navigator.clipboard) return
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }

  const handleDownload = () => {
    const text = isDirty ? currentDraft : baseMarkdown
    if (!text || typeof window === 'undefined') return
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = slugifyPlanFile(activePlan.title, activePlan.version)
    link.click()
    URL.revokeObjectURL(url)
  }

  const scrollToHeading = (headingId: string, inModal: boolean) => {
    if (typeof document === 'undefined') return
    const scope = inModal ? 'modal' : 'panel'
    const el = document.querySelector<HTMLElement>(
      `[data-plan-scroll-scope="${scope}"] [data-heading-id="${CSS.escape(headingId)}"]`,
    )
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const renderPlanVersionControl = () =>
    plans.length > 1 ? (
      <Select
        value={activePlan.id}
        onValueChange={(nextId) => {
          if (nextId) {
            setFeedbackOpen(false)
            onSelectPlan?.(nextId)
          }
        }}
      >
        <SelectTrigger
          size="sm"
          aria-label={isFr ? 'Version du plan' : 'Select plan version'}
          className="w-full max-w-60 min-w-0"
        >
          <SelectValue>
            {`Plan #${String(activePlan.version)} · ${activePlan.title}`}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {plans.map((entry) => {
            const meta = planStatusMeta(entry.status, isFr)
            return (
              <SelectItem key={entry.id} value={entry.id}>
                {`Plan #${String(entry.version)} · ${entry.title} (${meta.label})`}
              </SelectItem>
            )
          })}
        </SelectContent>
      </Select>
    ) : (
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
          {`Plan #${String(activePlan.version)}`}
        </span>
        <span className="truncate text-xs font-semibold text-foreground">
          {activePlan.title}
        </span>
      </div>
    )

  const renderRenderedDocument = (inModal: boolean) => (
    <div
      data-plan-scroll-scope={inModal ? 'modal' : 'panel'}
      className={cn(
        'flex flex-col gap-3 pb-2',
        inModal ? 'pr-3' : 'pr-2',
      )}
    >
      {currentDraft ? (
        <article
          className={cn(
            'rounded-xl border border-border/75 bg-card/70 shadow-2xs',
            inModal ? 'p-5 text-sm leading-relaxed' : 'p-3.5 text-xs leading-relaxed',
          )}
        >
          <Markdown
            content={currentDraft}
            size={inModal ? 'default' : 'compact'}
          />
        </article>
      ) : null}

      {activePlan.steps &&
      activePlan.steps.length > 0 &&
      Boolean(activePlan.content.trim()) ? (
        <div className="flex flex-col gap-1.5 rounded-xl border border-border/75 bg-card/70 p-3 shadow-2xs">
          <span className="text-xs font-semibold text-foreground">
            {isFr ? 'Étapes clés' : 'Implementation steps'}
          </span>
          {activePlan.steps.map((step, idx) => (
            <div
              key={`${String(idx)}-${step.title}`}
              className="flex items-start gap-2 rounded-lg bg-muted/35 px-2.5 py-1.5 text-xs"
            >
              <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold text-muted-foreground tabular-nums">
                {`${String(idx + 1)}.`}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-medium text-foreground">{step.title}</span>
                {step.detail ? (
                  <span className="text-muted-foreground">{step.detail}</span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )

  const renderOutlineStrip = (inModal: boolean) =>
    outlineHeadings.length >= 2 ? (
      <div
        data-slot="plan-section-outline"
        className="flex shrink-0 items-center gap-1 overflow-x-auto pb-1"
      >
        <ListTree className="me-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden />
        {outlineHeadings.map((h) => (
          <Button
            key={h.id}
            variant="ghost"
            size="xs"
            onClick={() => scrollToHeading(h.id, inModal)}
            className="shrink-0"
          >
            <span className="max-w-36 truncate">{h.text}</span>
          </Button>
        ))}
      </div>
    ) : null

  const renderApprovalDock = () =>
    isPending && (onApprove || onRequestChanges) ? (
      <div className="flex shrink-0 flex-col gap-2 border-t border-border/65 pt-2.5">
        {feedbackOpen && onRequestChanges ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault()
              const msg = feedbackDraft.trim()
              if (!msg) return
              void Promise.resolve(onRequestChanges(activePlan.id, msg)).then(() => {
                setFeedbackDraft('')
                setFeedbackOpen(false)
              })
            }}
          >
            <div className="min-w-0 flex-1">
              <Input
                autoFocus
                value={feedbackDraft}
                onChange={(event) => setFeedbackDraft(event.target.value)}
                placeholder={
                  isFr
                    ? 'Décrivez les modifications souhaitées...'
                    : 'Describe the changes you want...'
                }
                aria-label={isFr ? 'Modifications souhaitées' : 'Requested changes'}
              />
            </div>
            <Button
              type="submit"
              size="xs"
              variant="secondary"
              loading={isBusy}
              disabled={!feedbackDraft.trim()}
            >
              <Send aria-hidden />
              <span>{isFr ? 'Envoyer' : 'Send'}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={isFr ? 'Fermer' : 'Close'}
              onClick={() => setFeedbackOpen(false)}
            >
              <X aria-hidden />
            </Button>
          </form>
        ) : null}

        <div className="flex flex-col gap-1.5 @[440px]:flex-row @[440px]:items-center @[440px]:justify-between">
          <span className="text-[11px] text-muted-foreground">
            {isDirty
              ? isFr
                ? 'Modifications Markdown prêtes à envoyer'
                : 'Markdown edits ready to submit'
              : isFr
                ? 'Validez ou éditez ce plan avant exécution'
                : 'Review or edit this plan before execution'}
          </span>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {onRequestChanges ? (
              <Button
                variant="ghost"
                size="xs"
                disabled={isBusy}
                onClick={() => setFeedbackOpen((prev) => !prev)}
              >
                <MessageSquarePlus aria-hidden />
                <span>{denyText}</span>
              </Button>
            ) : null}

            {onApprove ? (
              <Button
                size="xs"
                loading={isBusy}
                onClick={() => {
                  void onApprove(
                    activePlan.id,
                    isDirty ? currentDraft : undefined,
                  )
                }}
              >
                <CheckCircle2 aria-hidden />
                <span>
                  {isDirty
                    ? isFr
                      ? 'Approuver modifié'
                      : 'Approve with edits'
                    : approveText}
                </span>
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    ) : null

  return (
    <>
      <div
        data-slot="plan-document-viewer"
        className={cn(
          '@container flex h-full min-h-0 w-full flex-col gap-2',
          className,
        )}
      >
        {/* Top Plan Selector + Document Actions Bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/65 pb-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {renderPlanVersionControl()}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <Badge variant={statusInfo.variant} size="sm">
              {statusInfo.label}
            </Badge>

            {isPending ? (
              <>
                {isDirty ? (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() =>
                      setEditState({
                        planId: activePlan.id,
                        editing: isEditing,
                        draft: baseMarkdown,
                      })
                    }
                    aria-label={isFr ? 'Réinitialiser' : 'Reset edits'}
                    title={isFr ? 'Réinitialiser le Markdown' : 'Reset edits'}
                  >
                    <RotateCcw aria-hidden />
                  </Button>
                ) : null}

                <Button
                  variant={isEditing ? 'secondary' : 'ghost'}
                  size="xs"
                  onClick={() =>
                    setEditState((prev) => {
                      const existingDraft =
                        prev?.planId === activePlan.id ? prev.draft : baseMarkdown
                      return {
                        planId: activePlan.id,
                        editing: !isEditing,
                        draft: existingDraft,
                      }
                    })
                  }
                >
                  {isEditing ? <Eye aria-hidden /> : <Edit3 aria-hidden />}
                  <span>
                    {isEditing
                      ? isFr
                        ? 'Aperçu'
                        : 'Preview'
                      : isFr
                        ? 'Modifier'
                        : 'Edit'}
                  </span>
                </Button>
              </>
            ) : null}

            <Button
              variant="ghost"
              size="icon-xs"
              onClick={handleCopy}
              aria-label={isFr ? 'Copier le Markdown' : 'Copy Markdown'}
              title={isFr ? 'Copier le Markdown' : 'Copy Markdown'}
            >
              {copied ? (
                <Check className="size-3 text-success" aria-hidden />
              ) : (
                <Copy aria-hidden />
              )}
            </Button>

            <Button
              variant="ghost"
              size="icon-xs"
              onClick={handleDownload}
              aria-label={isFr ? 'Exporter en .md' : 'Download .md'}
              title={isFr ? 'Exporter en .md' : 'Download .md'}
            >
              <Download aria-hidden />
            </Button>

            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => {
                setModalMode(isEditing ? 'split' : 'preview')
                setStudioOpen(true)
              }}
              aria-label={isFr ? 'Ouvrir en plein écran' : 'Expand Plan Studio'}
              title={isFr ? 'Ouvrir en plein écran' : 'Expand Plan Studio'}
            >
              <Maximize2 aria-hidden />
            </Button>
          </div>
        </div>

        {/* Quick Section Jump Bar */}
        {!isEditing ? renderOutlineStrip(false) : null}

        {/* Contextual Multi-Plan Status Banners */}
        {latestPlan.id !== activePlan.id ? (
          <div className="flex shrink-0 items-center justify-between gap-2 rounded-lg border border-border/75 bg-muted/45 px-2.5 py-1.5 text-xs text-muted-foreground">
            <span>
              {activePlan.status === 'superseded'
                ? isFr
                  ? `Ce plan a été remplacé par le Plan #${String(latestPlan.version)}.`
                  : `This plan was superseded by Plan #${String(latestPlan.version)}.`
                : isFr
                  ? `Une version plus récente est disponible (Plan #${String(latestPlan.version)}).`
                  : `A newer version is available (Plan #${String(latestPlan.version)}).`}
            </span>
            {onSelectPlan ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => onSelectPlan(latestPlan.id)}
              >
                <span>
                  {isFr
                    ? `Voir Plan #${String(latestPlan.version)}`
                    : `View Plan #${String(latestPlan.version)}`}
                </span>
              </Button>
            ) : null}
          </div>
        ) : null}

        {activePlan.status === 'changes_requested' && activePlan.feedback ? (
          <div className="shrink-0 rounded-lg border border-border/75 bg-muted/45 px-2.5 py-1.5 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">
              {isFr ? 'Modifications demandées : ' : 'Requested changes: '}
            </span>
            <span>{activePlan.feedback}</span>
          </div>
        ) : null}

        {/* Main Markdown Body or Live Monospace Markdown Editor */}
        {isEditing ? (
          <Textarea
            variant="code"
            value={currentDraft}
            onChange={(event) =>
              setEditState({
                planId: activePlan.id,
                editing: true,
                draft: event.target.value,
              })
            }
            aria-label={isFr ? 'Éditeur Markdown du plan' : 'Plan Markdown editor'}
            className="min-h-64 flex-1"
          />
        ) : (
          <ScrollArea className="min-h-0 flex-1">
            {renderRenderedDocument(false)}
          </ScrollArea>
        )}

        {renderApprovalDock()}
      </div>

      {/* Fullscreen Split-View Plan & Artifact Studio Modal */}
      {studioOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={activePlan.title}
              className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-sm sm:p-6"
              onClick={(event) => {
                if (event.target === event.currentTarget) setStudioOpen(false)
              }}
            >
              <div className="@container flex h-full max-h-full w-full max-w-5xl flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-background p-4 text-foreground shadow-2xl sm:p-5">
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    {renderPlanVersionControl()}
                    <Badge variant={statusInfo.variant} size="sm">
                      {statusInfo.label}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isPending ? (
                      <SlidingTabs
                        value={modalMode}
                        onChange={(next) => {
                          setModalMode(next)
                          if (next !== 'preview' && editState?.planId !== activePlan.id) {
                            setEditState({
                              planId: activePlan.id,
                              editing: next === 'edit',
                              draft: baseMarkdown,
                            })
                          }
                        }}
                        tabs={[
                          {
                            id: 'preview',
                            label: (
                              <span className="inline-flex items-center gap-1">
                                <Eye className="size-3" aria-hidden />
                                <span>{isFr ? 'Aperçu' : 'Preview'}</span>
                              </span>
                            ),
                          },
                          {
                            id: 'split',
                            label: (
                              <span className="inline-flex items-center gap-1">
                                <Columns2 className="size-3" aria-hidden />
                                <span>{isFr ? 'Côte à côte' : 'Split'}</span>
                              </span>
                            ),
                          },
                          {
                            id: 'edit',
                            label: (
                              <span className="inline-flex items-center gap-1">
                                <Edit3 className="size-3" aria-hidden />
                                <span>{isFr ? 'Éditer' : 'Edit'}</span>
                              </span>
                            ),
                          },
                        ]}
                      />
                    ) : null}

                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={handleCopy}
                      aria-label={isFr ? 'Copier le Markdown' : 'Copy Markdown'}
                    >
                      {copied ? (
                        <Check className="size-3 text-success" aria-hidden />
                      ) : (
                        <Copy aria-hidden />
                      )}
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={handleDownload}
                      aria-label={isFr ? 'Exporter en .md' : 'Download .md'}
                    >
                      <Download aria-hidden />
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setStudioOpen(false)}
                      aria-label={isFr ? 'Réduire' : 'Close fullscreen'}
                    >
                      <Minimize2 aria-hidden />
                    </Button>
                  </div>
                </div>

                {modalMode !== 'edit' ? renderOutlineStrip(true) : null}

                <div
                  className={cn(
                    'min-h-0 flex-1',
                    isPending && modalMode === 'split'
                      ? 'grid grid-cols-1 gap-3 md:grid-cols-2'
                      : 'flex flex-col',
                  )}
                >
                  {isPending && (modalMode === 'edit' || modalMode === 'split') ? (
                    <Textarea
                      variant="code"
                      resize="none"
                      value={currentDraft}
                      onChange={(event) =>
                        setEditState({
                          planId: activePlan.id,
                          editing: modalMode === 'edit',
                          draft: event.target.value,
                        })
                      }
                      aria-label={
                        isFr ? 'Éditeur Markdown du plan' : 'Plan Markdown editor'
                      }
                      className="h-full min-h-64 flex-1"
                    />
                  ) : null}

                  {!isPending || modalMode !== 'edit' ? (
                    <ScrollArea className="h-full min-h-0 flex-1">
                      {renderRenderedDocument(true)}
                    </ScrollArea>
                  ) : null}
                </div>

                {renderApprovalDock()}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
