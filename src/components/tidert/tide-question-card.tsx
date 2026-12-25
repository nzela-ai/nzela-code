'use client'

import { CheckCircle2, HelpCircle, SkipForward } from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Badge } from '@/components/ui/badge'
import { QuestionCard } from '@/components/ui/question-card'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { approvalToQuestion, selectPendingQuestions } from '@/lib/tidert/reducer'
import type { TideApprovalRecord } from '@/lib/tidert/types'

export function TideQuestionItem({
  approval,
  title,
  locale,
  onAnswer,
  onSkip,
}: {
  approval: TideApprovalRecord
  title?: string
  locale?: string
  onAnswer: (answer: string) => Promise<void> | void
  onSkip: () => Promise<void> | void
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const resolvedTitle = title ?? (isFr ? 'Question de l’agent' : 'Agent question')

  if (approval.status !== 'pending') {
    const hasExplicitAnswer = Boolean(approval.reason && approval.reason.trim())
    const approved =
      approval.status === 'approved' ||
      (approval.status === 'answered' && hasExplicitAnswer)
    const statusText = approved
      ? approval.reason?.trim() || (isFr ? 'Répondu' : 'Answered')
      : approval.status === 'answered'
        ? isFr
          ? 'Répondu dans le chat'
          : 'Answered in chat'
        : isFr
          ? 'Passée'
          : 'Skipped'

    return (
      <div
        data-slot="resolved-question-summary"
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-muted/35 px-3.5 py-2.5 text-sm"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {approved ? (
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
          ) : (
            <SkipForward className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <span className="min-w-0 truncate text-muted-foreground">
            {approval.question ?? (isFr ? 'Question' : 'Clarification')}
          </span>
        </div>
        <Badge variant={approved ? 'secondary' : 'neutral'} size="sm">
          <span className="max-w-72 truncate">{statusText}</span>
        </Badge>
      </div>
    )
  }

  return (
    <QuestionCard
      icon={<HelpCircle className="size-4 text-muted-foreground" aria-hidden />}
      title={resolvedTitle}
      questions={[approvalToQuestion(approval)]}
      onSubmitAnswers={(answers) => {
        void onAnswer(answers[0] ?? '')
      }}
      onSkip={() => {
        void onSkip()
      }}
    />
  )
}

/**
 * Connected `QuestionCard` pre-wired onto TideRT `approval.requested` (`kind === "question"`,
 * emitted by the runtime's `ask_user` action). Submits `{ answer, stream: true }`
 * and streams the continuation turn in a single `/v1` request.
 */
export function TideQuestionCard({
  approvalId,
  store,
  title,
  locale,
}: {
  approvalId?: string
  store?: TideRuntimeStore
  title?: string
  locale?: string
}) {
  const { state, answerQuestion, skipQuestion } = useTideRuntime(store)

  if (approvalId) {
    const item = state.approvals[approvalId]
    if (!item || item.kind !== 'question') return null
    return (
      <TideQuestionItem
        approval={item}
        title={title}
        locale={locale}
        onAnswer={(answer) => answerQuestion(item.id, answer)}
        onSkip={() => skipQuestion(item.id)}
      />
    )
  }

  const pending = selectPendingQuestions(state)
  if (pending.length === 0) return null

  return (
    <div className="flex flex-col gap-3">
      {pending.map((item) => (
        <TideQuestionItem
          key={item.id}
          approval={item}
          title={title}
          locale={locale}
          onAnswer={(answer) => answerQuestion(item.id, answer)}
          onSkip={() => skipQuestion(item.id)}
        />
      ))}
    </div>
  )
}
