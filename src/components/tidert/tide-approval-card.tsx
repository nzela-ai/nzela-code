'use client'

import { useState } from 'react'
import {
  CheckCircle2,
  FileCode2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react'

import { TideConnectApprovalCard } from '@/components/tidert/tide-connectors'
import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CodeBlock } from '@/components/ui/code-block'
import { Input } from '@/components/ui/input'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { formatToolDisplayName, selectPendingApprovals } from '@/lib/tidert/reducer'
import type { TideApprovalRecord } from '@/lib/tidert/types'

function riskBadgeVariant(risk?: string): 'destructive' | 'amber' | 'blue' | 'secondary' {
  const level = risk?.toLowerCase()
  if (level === 'high' || level === 'critical') return 'destructive'
  if (level === 'medium' || level === 'elevated') return 'amber'
  if (level === 'low') return 'blue'
  return 'secondary'
}

function formatRiskLabel(risk: string, isFr: boolean): string {
  const level = risk.toLowerCase()
  if (!isFr) return `Risk: ${risk}`
  if (level === 'critical') return 'Risque : critique'
  if (level === 'high') return 'Risque : élevé'
  if (level === 'medium' || level === 'elevated') return 'Risque : moyen'
  if (level === 'low') return 'Risque : faible'
  return `Risque : ${risk}`
}

function formatCanonicalToolName(approval: TideApprovalRecord): string {
  if (approval.server && approval.tool) {
    return `${approval.server}.${approval.tool}`
  }
  return approval.action.replace(/^mcp_/, '').replaceAll('__', '.')
}

function extractGuardDetails(
  guard: unknown,
  locale?: string,
): { rule?: string; message?: string } {
  if (!guard || typeof guard !== 'object') return {}
  const record = guard as Record<string, unknown>
  const rule = typeof record.rule === 'string' ? record.rule : undefined
  const rawMessage = record.message
  if (typeof rawMessage === 'string') {
    return { rule, message: rawMessage }
  }
  if (rawMessage && typeof rawMessage === 'object') {
    const map = rawMessage as Record<string, unknown>
    const short = locale?.split('-')[0] ?? 'en'
    const candidate =
      (locale && typeof map[locale] === 'string' ? (map[locale] as string) : undefined) ??
      (typeof map[short] === 'string' ? (map[short] as string) : undefined) ??
      (typeof map.en === 'string' ? (map.en as string) : undefined) ??
      Object.values(map).find((val): val is string => typeof val === 'string')
    return { rule, message: candidate }
  }
  return { rule }
}

export function TideApprovalItem({
  approval,
  onApprove,
  onApproveAlways,
  onDeny,
  showParams = true,
  locale,
}: {
  approval: TideApprovalRecord
  onApprove: (reason?: string) => Promise<void> | void
  onApproveAlways?: (reason?: string) => Promise<void> | void
  onDeny: (reason?: string) => Promise<void> | void
  showParams?: boolean
  locale?: string
}) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<'approve' | 'approve_always' | 'deny' | null>(null)
  const isFr = locale?.startsWith('fr') ?? false
  const canonicalTool = formatCanonicalToolName(approval)

  if (approval.status !== 'pending') {
    const approved = approval.status === 'approved'
    const sessionWide = approved && approval.scope === 'session'
    return (
      <div
        data-slot="approval-resolved-card"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm"
      >
        <div className="flex items-center gap-2">
          {approved ? (
            <CheckCircle2 className="size-4 text-success" aria-hidden />
          ) : (
            <XCircle className="size-4 text-destructive" aria-hidden />
          )}
          <span className="font-medium text-foreground">
            {formatToolDisplayName(
              approval.action,
              {
                tool: approval.tool,
                server: approval.server,
                arguments: approval.params,
              },
              locale,
            )}
          </span>
          <code className="text-xs text-muted-foreground">{canonicalTool}</code>
        </div>
        <div className="flex items-center gap-2">
          {approval.reason ? (
            <span className="text-xs text-muted-foreground">{approval.reason}</span>
          ) : null}
          <Badge variant={approved ? 'green' : 'destructive'} size="sm">
            {approved
              ? sessionWide
                ? isFr
                  ? 'Autorisé (session)'
                  : 'Allowed for session'
                : isFr
                  ? 'Autorisé'
                  : 'Approved'
              : isFr
                ? 'Refusé'
                : 'Denied'}
          </Badge>
        </div>
      </div>
    )
  }

  const lines = (approval.card ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const headline = lines.find((line) => !line.startsWith('- ') && !line.startsWith('* '))
  const bullets = lines
    .filter((line) => line.startsWith('- ') || line.startsWith('* '))
    .map((line) => line.slice(2).trim())

  const guardInfo = extractGuardDetails(approval.guard, locale)
  const primaryReason = guardInfo.message ?? approval.reason

  const shellCommand =
    typeof approval.params.command === 'string'
      ? approval.params.command
      : typeof approval.params.cmd === 'string'
        ? approval.params.cmd
        : undefined

  const targetPath =
    typeof approval.params.path === 'string'
      ? approval.params.path
      : typeof approval.params.file_path === 'string'
        ? approval.params.file_path
        : typeof approval.params.target === 'string'
          ? approval.params.target
          : undefined

  const filteredParams = Object.fromEntries(
    Object.entries(approval.params).filter(
      ([key]) =>
        key !== 'steps' &&
        key !== 'title' &&
        key !== 'description' &&
        key !== 'command' &&
        key !== 'cmd',
    ),
  )
  const hasParams = showParams && Object.keys(filteredParams).length > 0

  const handleDecision = async (kind: 'approve' | 'approve_always' | 'deny') => {
    setBusy(kind)
    try {
      const trimmed = note.trim() || undefined
      if (kind === 'approve_always' && onApproveAlways) {
        await onApproveAlways(trimmed)
      } else if (kind === 'approve') {
        await onApprove(trimmed)
      } else {
        await onDeny(trimmed)
      }
    } finally {
      setBusy(null)
    }
  }

  return (
    <div
      data-slot="approval-pending-card"
      className="flex flex-col gap-3.5 rounded-2xl border border-border bg-card p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
            {approval.risk === 'high' || approval.risk === 'critical' ? (
              <ShieldAlert className="size-4 text-destructive" aria-hidden />
            ) : shellCommand ? (
              <Terminal className="size-4 text-foreground" aria-hidden />
            ) : (
              <ShieldCheck className="size-4 text-foreground" aria-hidden />
            )}
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              {typeof approval.params.title === 'string'
                ? approval.params.title
                : formatToolDisplayName(
                    approval.action,
                    {
                      tool: approval.tool,
                      server: approval.server,
                      arguments: approval.params,
                    },
                    locale,
                  )}
            </p>
            <p className="text-xs text-muted-foreground">
              {isFr ? 'Outil contrôlé : ' : 'Gated tool: '}
              <code>{canonicalTool}</code>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {guardInfo.rule ? (
            <Badge variant="secondary" size="sm">
              {guardInfo.rule}
            </Badge>
          ) : null}
          {approval.risk ? (
            <Badge variant={riskBadgeVariant(approval.risk)} size="sm">
              {formatRiskLabel(approval.risk, isFr)}
            </Badge>
          ) : null}
          <Badge variant="amber" size="sm">
            {isFr ? 'Autorisation requise' : 'Awaiting decision'}
          </Badge>
        </div>
      </div>

      {primaryReason ? (
        <div className="rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-xs leading-relaxed text-foreground">
          {primaryReason}
        </div>
      ) : null}

      {headline && headline !== primaryReason ? (
        <p className="text-sm leading-relaxed text-muted-foreground">{headline}</p>
      ) : null}

      {targetPath ? (
        <div className="flex items-center gap-2 rounded-lg bg-muted/45 px-2.5 py-1.5 text-xs">
          <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate font-mono text-foreground">{targetPath}</span>
        </div>
      ) : null}

      {shellCommand ? (
        <CodeBlock
          filename="shell"
          language="sh"
          lineNumbers={false}
          download={false}
          code={shellCommand}
        />
      ) : null}

      {bullets.length > 0 ? (
        <ul className="flex flex-col gap-1.5 rounded-xl bg-muted/50 p-3 text-sm text-foreground">
          {bullets.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-foreground/60" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {hasParams ? (
        <CodeBlock
          filename={`${canonicalTool}.json`}
          language="ts"
          lineNumbers={false}
          download={false}
          code={JSON.stringify(filteredParams, null, 2)}
        />
      ) : null}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="flex-1">
          <Input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={
              isFr
                ? 'Note ou motif de refus (optionnel)...'
                : 'Optional audit note or denial reason...'
            }
            aria-label={isFr ? 'Motif d’autorisation' : 'Approval reason'}
            disabled={busy !== null}
          />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy !== null && busy !== 'deny'}
            loading={busy === 'deny'}
            onClick={() => void handleDecision('deny')}
          >
            <span>{isFr ? 'Refuser' : 'Deny'}</span>
          </Button>
          {onApproveAlways ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null && busy !== 'approve_always'}
              loading={busy === 'approve_always'}
              onClick={() => void handleDecision('approve_always')}
              title={
                isFr
                  ? 'Autoriser cet outil pour toute la session active'
                  : 'Allow this tool for the rest of the current session'
              }
            >
              <span>{isFr ? 'Toujours autoriser' : 'Always allow'}</span>
            </Button>
          ) : null}
          <Button
            size="sm"
            disabled={busy !== null && busy !== 'approve'}
            loading={busy === 'approve'}
            onClick={() => void handleDecision('approve')}
          >
            <span>{isFr ? 'Autoriser' : 'Approve'}</span>
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * Connected TideRT approval gate (`approval.requested` + `approval.resolved`).
 * Renders either a specific `approvalId` or every pending tool approval in the conversation.
 */
export function TideApprovalCard({
  approvalId,
  store,
  showParams = true,
  locale,
}: {
  approvalId?: string
  store?: TideRuntimeStore
  showParams?: boolean
  locale?: string
}) {
  const { state, approve, approveAlways, deny } = useTideRuntime(store)

  if (approvalId) {
    const item = state.approvals[approvalId]
    if (!item || item.kind === 'question' || item.kind === 'client_tool') return null
    if (item.card === 'connect' || item.action === 'request_connection') {
      return <TideConnectApprovalCard approval={item} store={store} locale={locale} />
    }
    return (
      <TideApprovalItem
        approval={item}
        showParams={showParams}
        locale={locale}
        onApprove={(reason) => approve(item.id, reason)}
        onApproveAlways={(reason) => approveAlways(item.id, reason)}
        onDeny={(reason) => deny(item.id, reason)}
      />
    )
  }

  const pending = selectPendingApprovals(state)
  if (pending.length === 0) return null

  return (
    <div className="flex flex-col gap-3">
      {pending.map((item) =>
        item.card === 'connect' || item.action === 'request_connection' ? (
          <TideConnectApprovalCard
            key={item.id}
            approval={item}
            store={store}
            locale={locale}
          />
        ) : (
          <TideApprovalItem
            key={item.id}
            approval={item}
            showParams={showParams}
            locale={locale}
            onApprove={(reason) => approve(item.id, reason)}
            onApproveAlways={(reason) => approveAlways(item.id, reason)}
            onDeny={(reason) => deny(item.id, reason)}
          />
        ),
      )}
    </div>
  )
}
