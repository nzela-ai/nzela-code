export type PlanDocumentStep = {
  title: string
  detail?: string
}

export type PlanDocumentStatus =
  | 'pending'
  | 'approved'
  | 'edited_approved'
  | 'changes_requested'
  | 'superseded'
  | 'cancelled'

export type PlanDocumentEntry = {
  id: string
  version: number
  title: string
  content: string
  steps?: PlanDocumentStep[]
  status: PlanDocumentStatus
  editedContent?: string
  feedback?: string
  approveLabel?: string
  denyLabel?: string
  createdAt?: string
  resolvedAt?: string
}

export function serializePlanStepsToMarkdown(
  title: string,
  steps: readonly PlanDocumentStep[],
): string {
  if (steps.length === 0) return title ? `# ${title}\n` : ''
  const lines: string[] = []
  if (title) {
    lines.push(`## ${title}`, '')
  }
  steps.forEach((step, idx) => {
    lines.push(`${String(idx + 1)}. **${step.title}**`)
    if (step.detail) {
      lines.push(`   ${step.detail}`)
    }
  })
  return lines.join('\n')
}
