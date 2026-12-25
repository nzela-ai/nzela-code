'use client'

import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Square,
  Terminal,
  Wrench,
} from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Orb } from '@/components/ui/orb'
import { TextShimmer } from '@/components/ui/text-shimmer'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { formatToolDisplayName } from '@/lib/tidert/reducer'
import type { TideBackgroundTaskRecord, TideSubagentRecord } from '@/lib/tidert/types'
import { cn } from '@/lib/utils'

function formatDuration(ms: number): string {
  if (ms <= 0) return '0.0s'
  if (ms < 1000) return `${String(ms)}ms`
  const sec = ms / 1000
  if (sec < 60) return `${sec < 10 ? sec.toFixed(1) : String(Math.round(sec))}s`
  const mins = Math.floor(sec / 60)
  const rem = Math.round(sec % 60)
  return rem > 0 ? `${String(mins)}m ${String(rem)}s` : `${String(mins)}m`
}

function formatTokenTotal(input: number, output: number): string | null {
  const total = input + output
  if (total <= 0) return null
  return total >= 1000 ? `${(total / 1000).toFixed(1)}k tok` : `${String(total)} tok`
}

function statusLabel(status: string, isFr: boolean): string {
  if (status === 'running' || status === 'pending') return isFr ? 'En cours' : 'Running'
  if (status === 'completed' || status === 'done') return isFr ? 'Terminé' : 'Done'
  if (status === 'failed' || status === 'errored' || status === 'error') {
    return isFr ? 'Échec' : 'Failed'
  }
  if (status === 'cancelled' || status === 'canceled') {
    return isFr ? 'Annulé' : 'Cancelled'
  }
  if (status === 'queued') return isFr ? 'En file' : 'Queued'
  return status
}

function statusBadgeVariant(
  status: string,
): 'blue' | 'green' | 'destructive' | 'neutral' {
  if (status === 'running' || status === 'pending') return 'blue'
  if (status === 'completed' || status === 'done') return 'green'
  if (status === 'failed' || status === 'errored' || status === 'error') {
    return 'destructive'
  }
  return 'neutral'
}

export function TideSubagentItem({
  subagent,
  locale,
  onCancel,
}: {
  subagent: TideSubagentRecord
  locale?: string
  onCancel?: (subConversationId: string) => void
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const running = subagent.status === 'running'
  const tokens = formatTokenTotal(subagent.usage.input_tokens, subagent.usage.output_tokens)

  return (
    <div
      data-slot="subagent-card"
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {running ? (
            <Orb variant="S2" size={18} label={`${subagent.agent} active`} />
          ) : subagent.status === 'failed' ? (
            <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden />
          ) : (
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
          )}
          <span className="truncate text-sm font-semibold text-foreground">{subagent.agent}</span>
          <Badge variant={statusBadgeVariant(subagent.status)} size="sm">
            {statusLabel(subagent.status, isFr)}
          </Badge>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
          {subagent.toolCalls > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Wrench className="size-3" aria-hidden />
              {subagent.toolCalls}
            </span>
          ) : null}
          {tokens ? (
            <span className="inline-flex items-center gap-1">
              <Cpu className="size-3" aria-hidden />
              {tokens}
            </span>
          ) : null}
          {subagent.durationMs > 0 ? <span>{formatDuration(subagent.durationMs)}</span> : null}
          {running && subagent.conversation && onCancel ? (
            <Button
              variant="ghost"
              size="xs"
              aria-label={`${isFr ? 'Arrêter' : 'Stop'} ${subagent.agent}`}
              onClick={() => onCancel(subagent.conversation!)}
            >
              <Square aria-hidden />
              <span>{isFr ? 'Arrêter' : 'Stop'}</span>
            </Button>
          ) : null}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">{subagent.task}</p>

      {running && subagent.currentTool ? (
        <div className="flex items-center gap-1.5 text-xs text-foreground">
          <Wrench className="size-3 text-muted-foreground" aria-hidden />
          <TextShimmer duration={1.4}>
            {`${isFr ? 'Exécution de' : 'Calling'} ${formatToolDisplayName(subagent.currentTool)}`}
          </TextShimmer>
        </div>
      ) : null}

      {subagent.result ? (
        <p className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs text-foreground">
          {subagent.result}
        </p>
      ) : null}

      {subagent.error ? (
        <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          {subagent.error}
        </p>
      ) : null}
    </div>
  )
}

export function TideBackgroundTaskItem({
  task,
  locale,
  onCancel,
}: {
  task: TideBackgroundTaskRecord
  locale?: string
  onCancel?: (taskId: string) => void
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const running = task.status === 'running' || task.status === 'pending'
  const failed =
    task.status === 'failed' || task.status === 'errored' || task.status === 'error' || Boolean(task.error)
  const displayTitle =
    task.label ||
    (task.tool ? formatToolDisplayName(task.tool) : isFr ? 'Tâche de fond' : 'Background task')

  return (
    <div
      data-slot="background-task-card"
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {running ? (
            <Orb variant="S2" size={18} label={`${displayTitle} active`} />
          ) : failed ? (
            <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden />
          ) : (
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
          )}
          {running ? (
            <span className="truncate text-sm font-medium">
              <TextShimmer duration={1.5}>{displayTitle}</TextShimmer>
            </span>
          ) : (
            <span className="truncate text-sm font-medium text-foreground">
              {displayTitle}
            </span>
          )}
          <Badge variant={statusBadgeVariant(failed ? 'failed' : task.status)} size="sm">
            {statusLabel(failed ? 'failed' : task.status, isFr)}
          </Badge>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
          {task.tool ? (
            <span className="inline-flex items-center gap-1">
              <Terminal className="size-3" aria-hidden />
              <span>{formatToolDisplayName(task.tool)}</span>
            </span>
          ) : null}
          {typeof task.elapsed_ms === 'number' && task.elapsed_ms > 0 ? (
            <span>{formatDuration(task.elapsed_ms)}</span>
          ) : null}
          {running && onCancel ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onCancel(task.task_id)}
              title={isFr ? 'Arrêter la tâche de fond' : 'Stop background task'}
            >
              <Square aria-hidden />
              <span>{isFr ? 'Arrêter' : 'Stop'}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {task.error ? (
        <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          {task.error}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Live sub-agent monitor wired directly onto TideRT `agent.started`, `agent.progress`,
 * and `agent.ended` events (including individual sub-agent `POST /v1/conversations/{sub_id}/cancel`).
 */
export function TideSubagentsBar({
  runId,
  locale,
  store,
}: {
  runId?: string
  locale?: string
  store?: TideRuntimeStore
}) {
  const { state, cancel } = useTideRuntime(store)

  if (runId) {
    const single = state.subagents[runId]
    if (!single) return null
    return (
      <TideSubagentItem
        subagent={single}
        locale={locale}
        onCancel={(subConv) => {
          void cancel(subConv)
        }}
      />
    )
  }

  const list = state.subagentOrder
    .map((id) => state.subagents[id])
    .filter((entry): entry is TideSubagentRecord => Boolean(entry))

  if (list.length === 0) return null

  return (
    <div className="@container">
      <div className="grid gap-2.5 @lg:grid-cols-2">
        {list.map((sub) => (
          <TideSubagentItem
            key={sub.run}
            subagent={sub}
            locale={locale}
            onCancel={(subConv) => {
              void cancel(subConv)
            }}
          />
        ))}
      </div>
    </div>
  )
}

/**
 * Studio monitor panel dedicated exclusively to sub-agents (`agent.started`, `agent.progress`, `agent.ended`)
 * and asynchronous background tasks (`task.updated`), never mixing in the agent's `plan.updated` todo list.
 */
export function TideAgentsPanel({
  store,
  locale,
  hideWhenEmpty = false,
  className,
}: {
  store?: TideRuntimeStore
  locale?: string
  hideWhenEmpty?: boolean
  className?: string
}) {
  const { state, cancelBackgroundTask } = useTideRuntime(store)
  const isFr = locale?.startsWith('fr') ?? false

  const subagentsCount = state.subagentOrder.filter((id) => Boolean(state.subagents[id])).length
  const backgroundTasks = Object.values(state.backgroundTasks)

  if (subagentsCount === 0 && backgroundTasks.length === 0) {
    if (hideWhenEmpty) return null
    return (
      <div
        data-slot="agents-panel-empty"
        className={cn(
          'flex h-full min-h-48 flex-col items-center justify-center gap-2 px-4 py-12 text-center',
          className,
        )}
      >
        <div className="grid size-9 place-items-center rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-border/50">
          <Bot className="size-4" aria-hidden />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium text-foreground/85">
            {isFr
              ? 'Aucun sous-agent ni tâche de fond'
              : 'No sub-agents or background tasks'}
          </p>
          <p className="max-w-56 text-xs leading-relaxed text-muted-foreground">
            {isFr
              ? 'Les sous-agents actifs et processus en arrière-plan s’affichent ici en direct.'
              : 'Active sub-agents and background processes appear here in real time.'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div data-slot="agents-panel" className={cn('flex flex-col gap-3', className)}>
      {subagentsCount > 0 ? (
        <div className="flex flex-col gap-2">
          {backgroundTasks.length > 0 ? (
            <span className="px-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {isFr ? 'Sous-agents' : 'Sub-agents'}
            </span>
          ) : null}
          <TideSubagentsBar store={store} locale={locale} />
        </div>
      ) : null}

      {backgroundTasks.length > 0 ? (
        <div className="flex flex-col gap-2">
          {subagentsCount > 0 ? (
            <span className="px-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {isFr ? 'Tâches de fond' : 'Background tasks'}
            </span>
          ) : null}
          <div className="flex flex-col gap-2.5">
            {backgroundTasks.map((task) => (
              <TideBackgroundTaskItem
                key={task.task_id}
                task={task}
                locale={locale}
                onCancel={(taskId) => {
                  void cancelBackgroundTask(taskId)
                }}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
