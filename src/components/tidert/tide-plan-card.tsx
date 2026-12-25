'use client'

import { useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PlanCard } from '@/components/ui/plan-card'
import {
  PlanArtifactCard,
  PlanDocumentViewer,
} from '@/components/ui/plan-document'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { selectTidePlan, selectTidePlans } from '@/lib/tidert/reducer'
import type { TideRuntimeState } from '@/lib/tidert/types'

function resolvePlanApproveTarget(
  state: TideRuntimeState,
  targetModeOnApprove: string | undefined,
  locale?: string,
): {
  targetMode: string | undefined
  defaultApproveLabel: string
} {
  const isFr = locale?.startsWith('fr') ?? false
  const targetMode =
    targetModeOnApprove !== undefined
      ? targetModeOnApprove || undefined
      : state.mode === 'plan' &&
          state.agentInterface?.modes?.some((mode) => mode.id === 'build')
        ? 'build'
        : undefined

  if (targetMode) {
    const modeEntry = state.agentInterface?.modes?.find(
      (mode) => mode.id === targetMode,
    )
    const modeLabel =
      (isFr ? modeEntry?.i18n?.fr?.label : undefined) ??
      modeEntry?.label ??
      `${targetMode.slice(0, 1).toUpperCase()}${targetMode.slice(1)}`
    return {
      targetMode,
      defaultApproveLabel: isFr
        ? `Approuver & ${modeLabel}`
        : `Approve & ${modeLabel}`,
    }
  }

  return {
    targetMode: undefined,
    defaultApproveLabel: isFr ? 'Approuver le plan' : 'Approve plan',
  }
}

/**
 * `PlanCard` pre-wired onto TideRT plan approvals (`approval.requested` with `steps` or bullet card)
 * and multi-agent execution steps (`agent.started` / `agent.ended`).
 */
export function TidePlanCard({
  store,
  autoApproveIn,
  visibleSteps = 4,
}: {
  store?: TideRuntimeStore
  autoApproveIn?: number
  visibleSteps?: number
}) {
  const { state, approve, deny } = useTideRuntime(store)
  const { approval, title, description, steps } = selectTidePlan(state)

  if (steps.length === 0) return null

  const isPendingApproval = approval?.status === 'pending'

  return (
    <div className="flex flex-col gap-2">
      <PlanCard
        icon={<Sparkles className="size-4 text-foreground" aria-hidden />}
        title={title}
        description={description}
        steps={steps}
        visibleSteps={visibleSteps}
        autoApproveIn={isPendingApproval ? autoApproveIn : undefined}
        approveLabel={
          isPendingApproval
            ? 'Approve plan'
            : approval?.status === 'approved'
              ? 'Approved'
              : 'Continue'
        }
        onApprove={
          isPendingApproval && approval
            ? () => {
                void approve(approval.id)
              }
            : undefined
        }
      />

      {isPendingApproval && approval ? (
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            {approval.risk ? (
              <Badge variant="amber" size="sm">
                {`Risk: ${approval.risk}`}
              </Badge>
            ) : null}
            <span className="text-xs text-muted-foreground">
              Action: <code>{approval.action}</code>
            </span>
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              void deny(approval.id, 'Plan rejected by user')
            }}
          >
            Reject plan
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/**
 * Inline `/v1`-wired `<PlanArtifactCard />` for a specific plan approval (`response_type: "plan"`).
 * Automatically numbers multi-plan revisions (`Plan #1`, `Plan #2`, ...), switches mode on approval
 * when configured, and pairs with `<TidePlanPanel />` via `onOpenPlan` (or expands inline in 1-column chats).
 */
export function TidePlanArtifactCard({
  approvalId,
  store,
  targetModeOnApprove,
  onOpenPlan,
  locale,
  className,
}: {
  approvalId: string
  store?: TideRuntimeStore
  targetModeOnApprove?: string
  onOpenPlan?: (planId: string) => void
  locale?: string
  className?: string
}) {
  const { state, approvePlan, requestPlanChanges } = useTideRuntime(store)
  const [busy, setBusy] = useState(false)

  const plans = useMemo(() => selectTidePlans(state), [state])
  const plan = useMemo(
    () => plans.find((entry) => entry.id === approvalId) ?? null,
    [approvalId, plans],
  )

  if (!plan) return null

  const { targetMode, defaultApproveLabel } = resolvePlanApproveTarget(
    state,
    targetModeOnApprove,
    locale,
  )

  return (
    <PlanArtifactCard
      plan={plan}
      totalPlans={plans.length}
      busy={busy}
      defaultApproveLabel={defaultApproveLabel}
      locale={locale}
      className={className}
      onOpenPlan={onOpenPlan}
      onApprove={async (planId, editedContent) => {
        setBusy(true)
        try {
          await approvePlan(planId, { editedContent, targetMode })
        } finally {
          setBusy(false)
        }
      }}
      onRequestChanges={async (planId, feedback) => {
        setBusy(true)
        try {
          await requestPlanChanges(planId, feedback)
        } finally {
          setBusy(false)
        }
      }}
    />
  )
}

/**
 * Full-height `/v1`-wired Markdown Plan Studio panel (`<PlanDocumentViewer />`) supporting
 * multi-plan history (`Plan #1`, `Plan #2`, ...), in-place Markdown editing before approval,
 * `.md` copy/export, revision feedback, and atomic mode transition (e.g. `plan` -> `build`).
 */
export function TidePlanPanel({
  store,
  selectedPlanId,
  onSelectPlan,
  targetModeOnApprove,
  emptyLabel,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  selectedPlanId?: string | null
  onSelectPlan?: (planId: string) => void
  targetModeOnApprove?: string
  emptyLabel?: string
  locale?: string
  className?: string
}) {
  const { state, approvePlan, requestPlanChanges } = useTideRuntime(store)
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null)

  const plans = useMemo(() => selectTidePlans(state), [state])
  const { targetMode, defaultApproveLabel } = resolvePlanApproveTarget(
    state,
    targetModeOnApprove,
    locale,
  )

  return (
    <PlanDocumentViewer
      plans={plans}
      selectedPlanId={selectedPlanId}
      onSelectPlan={onSelectPlan}
      busyPlanId={busyPlanId}
      defaultApproveLabel={defaultApproveLabel}
      emptyLabel={emptyLabel}
      locale={locale}
      className={className}
      onApprove={async (planId, editedContent) => {
        setBusyPlanId(planId)
        try {
          await approvePlan(planId, { editedContent, targetMode })
        } finally {
          setBusyPlanId(null)
        }
      }}
      onRequestChanges={async (planId, feedback) => {
        setBusyPlanId(planId)
        try {
          await requestPlanChanges(planId, feedback)
        } finally {
          setBusyPlanId(null)
        }
      }}
    />
  )
}
