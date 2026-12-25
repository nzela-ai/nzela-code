import type {
  TideAgentInfo,
  TideApprovalDecisionInput,
  TideAttachment,
  TideConnectorRecord,
  TideContextWindow,
  TideConversationSummary,
  TideFollowParams,
  TideKnowledgeBase,
  TideKnowledgeDocument,
  TideMeProfile,
  TideMessagePin,
  TidePromptSnippet,
  TideReasoningEffort,
  TideSSEEnvelope,
  TideTransport,
  TideUserSkill,
  TideWireEvent,
} from '@/lib/tidert/types'

export type TideScenarioId =
  | 'coding-agent-workspace'
  | 'multi-plan-review'
  | 'auto-mode-switch'
  | 'multi-agent-release'
  | 'tool-approval'
  | 'ask-user-question'
  | 'generative-tools'
  | 'error-recovery'

export type TideScenarioMeta = {
  id: TideScenarioId
  label: string
  agent: string
  prompt: string
  description: string
}

export const TIDE_DEMO_SCENARIOS: TideScenarioMeta[] = [
  {
    id: 'coding-agent-workspace',
    label: 'Coding Agent (Modes + Diff)',
    agent: 'code-architect',
    prompt: 'Refactor auth middleware to enforce token rotation and run the test suite.',
    description:
      'Streams thinking.delta, dynamic mode.changed, plan.updated todos, live tool.progress stdout, unified diff on tool.result, and file.changed.',
  },
  {
    id: 'multi-plan-review',
    label: 'Plan Studio (Multi-Plan + Edit)',
    agent: 'code-architect',
    prompt: 'Draft a clear step-by-step implementation plan before touching any source files.',
    description:
      'Demonstrates multi-plan session history (Plan #1 revised -> Plan #2 pending), in-place Markdown editing, and atomic Plan -> Build mode transition.',
  },
  {
    id: 'auto-mode-switch',
    label: 'Auto Mode Switch (Plan -> Build)',
    agent: 'code-architect',
    prompt: 'Map the auth middleware and switch automatically from Plan to Build mode.',
    description:
      'Emits approval.requested (kind: mode_switch) with an opt-out draining bar that auto-applies mode.changed unless cancelled.',
  },
  {
    id: 'multi-agent-release',
    label: 'Sub-agents + Trace',
    agent: 'release-coordinator',
    prompt: 'Audit the v1.4 release, verify benchmarks, and summarize the rollout status.',
    description:
      'Streams turn.started, context_builder discovery, parallel sub-agents (?agents=all), tool calls, and text.delta chunks.',
  },
  {
    id: 'tool-approval',
    label: 'Approval Gate',
    agent: 'infra-operator',
    prompt: 'Apply the production rate-limit migration on cluster eu-west-1.',
    description:
      'Pauses on approval.requested (kind: tool_call) with a risk badge and plan steps, then resumes once approved or denied.',
  },
  {
    id: 'ask-user-question',
    label: 'Ask User (QuestionCard)',
    agent: 'architect',
    prompt: 'Configure the persistence backend for our self-hosted TideRT deployment.',
    description:
      'Emits approval.requested (kind: question) from ask_user, wires directly into QuestionCard, and continues with your answer.',
  },
  {
    id: 'generative-tools',
    label: 'Generative UI + Client Tool',
    agent: 'workspace-copilot',
    prompt: 'Show the diff on handler.ts, cite the protocol docs, and check regional status.',
    description:
      'Streams structured tool.result payloads (CodeBlock diff, Citation, Weather, ProductCards) plus a browser client_tool callback.',
  },
  {
    id: 'error-recovery',
    label: 'Retryable Error',
    agent: 'assistant',
    prompt: 'Generate the quarterly latency report from upstream telemetry.',
    description:
      'Emits a retryable error event on the first attempt and succeeds cleanly when retried.',
  },
]

const DEMO_AGENTS: TideAgentInfo[] = [
  {
    id: 'code-architect',
    name: 'Code Architect',
    description: 'Full-stack coding agent with dynamic manifest modes, live stdout, and unified diffs.',
    category: 'engineering',
    kind: 'chat',
    interface: {
      greeting: 'Select a workspace directory or ask me to inspect, refactor, and test your codebase.',
      workdir_mode: 'auto',
      default_mode: 'build',
      modes: [
        {
          id: 'plan',
          label: 'Plan',
          description: 'Read-only exploration and architecture design',
          icon: 'map',
          accent: 'cyan',
          default: false,
          i18n: { fr: { label: 'Plan', description: 'Exploration en lecture seule' } },
        },
        {
          id: 'build',
          label: 'Build',
          description: 'Edit files, run commands, and verify tests',
          icon: 'wrench',
          accent: 'primary',
          default: true,
          i18n: { fr: { label: 'Build', description: 'Édition et tests' } },
        },
        {
          id: 'review',
          label: 'Review',
          description: 'Security and diff review without modifying files',
          icon: 'shield',
          accent: 'purple',
          default: false,
          i18n: { fr: { label: 'Revue', description: 'Audit sécurité et diff' } },
        },
      ],
      models: [
        { id: 'anthropic/claude-sonnet-4-6', default: true },
        { id: 'anthropic/claude-opus-4-6', default: false },
        { id: 'openai/gpt-5.4', default: false },
      ],
      slash_commands: [
        { command: '/review', description: 'Audit current workspace diff for regressions' },
        { command: '/test', description: 'Run unit and integration test suites' },
        { command: '/compact', description: 'Summarize older turns to free context window' },
      ],
      quick_prompts: [
        {
          label: 'Refactor auth + run tests',
          message: 'Refactor auth middleware to enforce token rotation and run the test suite.',
        },
        {
          label: 'Audit workspace diff',
          message: '/review Check recent changes for race conditions and missing error checks.',
        },
      ],
      features: {
        show_work: true,
        thinking: true,
        subagents: true,
        workspace: true,
        user_skills: true,
        agent_can_switch_mode: true,
      },
    },
  },
  {
    id: 'release-coordinator',
    name: 'Release Coordinator',
    description: 'Coordinates sub-agents for audits, benchmarks, and release notes.',
    category: 'engineering',
    kind: 'chat',
  },
  {
    id: 'infra-operator',
    name: 'Infra Operator',
    description: 'Executes gated infrastructure migrations with explicit human approval.',
    category: 'operations',
    kind: 'chat',
  },
  {
    id: 'architect',
    name: 'Deployment Architect',
    description: 'Clarifies environment constraints via ask_user questions.',
    category: 'architecture',
    kind: 'chat',
  },
  {
    id: 'workspace-copilot',
    name: 'Workspace Copilot',
    description: 'Returns diffs, citations, cards, and invokes client_tool handlers.',
    category: 'product',
    kind: 'chat',
  },
]

type ScheduledFrame = {
  delayMs: number
  isSubagent?: boolean
  isModeSwitchWindow?: boolean
  build: (seq: () => number, isoAt: () => string) => TideWireEvent
}

function waitMs(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false)
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function waitInterruptibleMs(
  ms: number,
  signal: AbortSignal | undefined,
  registerWake: (wake: () => void) => void,
): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false)
  return new Promise((resolve) => {
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve(ok)
    }
    const onAbort = () => finish(false)
    const timer = setTimeout(() => finish(true), ms)
    signal?.addEventListener('abort', onAbort, { once: true })
    registerWake(() => finish(true))
  })
}

function streamChunks(
  fullText: string,
  chunkSize = 26,
  stepMs = 38,
): ScheduledFrame[] {
  const frames: ScheduledFrame[] = []
  for (let i = 0; i < fullText.length; i += chunkSize) {
    const slice = fullText.slice(i, i + chunkSize)
    frames.push({
      delayMs: stepMs,
      build: (seq, isoAt) => ({
        type: 'text.delta',
        seq: seq(),
        at: isoAt(),
        text: slice,
      }),
    })
  }
  frames.push({
    delayMs: 25,
    build: (seq, isoAt) => ({
      type: 'message',
      seq: seq(),
      at: isoAt(),
      role: 'assistant',
      content: fullText,
    }),
  })
  return frames
}

function inferScenario(prompt: string, fallback: TideScenarioId, agent: string): TideScenarioId {
  if (fallback === 'multi-plan-review') return 'multi-plan-review'
  const lower = prompt.toLowerCase()
  if (
    lower.includes('implementation plan') ||
    lower.includes('plan d’implémentation') ||
    lower.includes("plan d'implémentation")
  )
    return 'multi-plan-review'
  if (lower.includes('switch automatically') || lower.includes('plan to build'))
    return 'auto-mode-switch'
  if (lower.includes('refactor') || lower.includes('test suite'))
    return 'coding-agent-workspace'
  if (agent === 'infra-operator' || lower.includes('migration') || lower.includes('rate-limit'))
    return 'tool-approval'
  if (agent === 'architect' || lower.includes('persistence') || lower.includes('configure'))
    return 'ask-user-question'
  if (
    agent === 'workspace-copilot' ||
    lower.includes('diff') ||
    lower.includes('cite') ||
    lower.includes('weather')
  )
    return 'generative-tools'
  if (lower.includes('quarterly latency') || lower.includes('upstream telemetry'))
    return 'error-recovery'
  if (agent === 'release-coordinator' || lower.includes('audit') || lower.includes('release'))
    return 'multi-agent-release'
  if (fallback === 'auto-mode-switch') return 'auto-mode-switch'
  if (agent === 'code-architect') return 'coding-agent-workspace'
  return fallback
}

type ReplaySession = {
  id: string
  agent: string
  title: string
  model?: string
  mode?: string
  workdir?: string
  reasoningEffort?: TideReasoningEffort
  contextWindow: TideContextWindow
  scenario: TideScenarioId
  seq: number
  clockMs: number
  envelopes: TideSSEEnvelope[]
  pendingFrames: ScheduledFrame[]
  resumeOnDecision?: (decision: TideApprovalDecisionInput) => ScheduledFrame[]
  modeSwitchDecision?: 'approved' | 'denied'
  wakeFrameWait?: () => void
  pumping?: boolean
  waitingApproval?: boolean
  pumpAbort?: AbortController
  listeners?: Set<(env: TideSSEEnvelope, isSubagent: boolean) => void>
  attempts: number
  cancelled: boolean
}

/**
 * In-memory TideRT /v1 SSE replay transport.
 * Emits authentic TideRT `/v1` event frames (`id:`, `seq`, `at`, sub-agent `conversation` + `path`,
 * `approval.requested` pause/resume, and `cancel`) so every component works interactively offline.
 */
export function createReplayTideTransport(options: {
  defaultScenario?: TideScenarioId
  speedMultiplier?: number
} = {}): TideTransport & {
  setScenario: (scenario: TideScenarioId) => void
  getScenario: () => TideScenarioId
} {
  let activeScenario: TideScenarioId = options.defaultScenario ?? 'multi-agent-release'
  const speed = options.speedMultiplier ?? 1
  const sessions = new Map<string, ReplaySession>()
  const globalListeners = new Set<{
    agent?: string
    deltas?: boolean
    onEnvelope: (env: TideSSEEnvelope) => void
  }>()
  let errorAttemptCounter = 0

  const sessionWireStatus = (session: ReplaySession) =>
    session.waitingApproval
      ? ('waiting_approval' as const)
      : session.pumping || session.pendingFrames.length > 0
        ? ('running' as const)
        : ('idle' as const)

  const summarizeSession = (session: ReplaySession): TideConversationSummary => ({
    id: session.id,
    agent: session.agent,
    status: sessionWireStatus(session),
    turn_status: session.cancelled ? 'interrupted' : undefined,
    pending_approvals: session.waitingApproval ? 1 : 0,
    title: session.title,
    model: session.model,
    mode: session.mode,
    workdir: session.workdir,
    reasoning_effort: session.reasoningEffort,
    last_seq: session.seq,
    context_window: session.contextWindow,
    created_at: new Date(session.clockMs).toISOString(),
    updated_at: new Date(session.clockMs).toISOString(),
  })

  const nextEnvelope = (
    session: ReplaySession,
    frame: ScheduledFrame,
  ): TideSSEEnvelope => {
    session.clockMs += Math.max(45, frame.delayMs * 3)
    const isoAt = () => new Date(session.clockMs).toISOString()
    if (frame.isSubagent) {
      let subSeq = 1
      const ev = frame.build(() => subSeq++, isoAt)
      return { event: ev }
    }
    const allocSeq = () => {
      session.seq += 1
      return session.seq
    }
    const ev = frame.build(allocSeq, isoAt)
    const sseId = 'seq' in ev ? String(ev.seq) : undefined
    return { sseId, event: ev }
  }

  const broadcastSessionEnvelope = (
    session: ReplaySession,
    env: TideSSEEnvelope,
    isSubagent: boolean,
  ) => {
    session.envelopes.push(env)
    if (session.listeners) {
      for (const listener of session.listeners) {
        listener(env, isSubagent)
      }
    }
    const isDelta =
      env.event.type === 'text.delta' || env.event.type === 'thinking.delta'
    for (const sub of globalListeners) {
      if (sub.agent && sub.agent !== session.agent) continue
      if (isDelta && !sub.deltas) continue
      const globalEnv: TideSSEEnvelope = {
        sseId: `${session.id}/${env.sseId ?? String(session.seq)}`,
        event: {
          ...env.event,
          conversation: session.id,
          agent: session.agent,
          ...(isSubagent ? { parent: session.id } : {}),
        } as TideWireEvent,
      }
      sub.onEnvelope(globalEnv)
    }
  }

  const startSessionPump = (session: ReplaySession) => {
    if (session.pumping || session.cancelled || session.waitingApproval) return
    if (session.pendingFrames.length === 0) return

    session.pumping = true
    const controller = new AbortController()
    session.pumpAbort = controller

    void (async () => {
      try {
        while (
          session.pendingFrames.length > 0 &&
          !session.cancelled &&
          !session.waitingApproval &&
          !controller.signal.aborted
        ) {
          const nextFrame = session.pendingFrames.shift()
          if (!nextFrame) break

          let ok = true
          if (nextFrame.isModeSwitchWindow) {
            if (session.modeSwitchDecision !== 'denied') {
              ok = await waitInterruptibleMs(
                Math.max(400, Math.round(nextFrame.delayMs / speed)),
                controller.signal,
                (wake) => {
                  session.wakeFrameWait = wake
                },
              )
              session.wakeFrameWait = undefined
            }
            if (!ok || session.cancelled || controller.signal.aborted) return
            if (session.modeSwitchDecision === 'denied') {
              session.mode = 'plan'
              session.pendingFrames = [
                ...streamChunks(
                  'Mode switch cancelled. Staying in read-only Plan mode without modifying workspace files.',
                ),
                {
                  delayMs: 35,
                  build: (seq, isoAt) => ({
                    type: 'turn.ended',
                    seq: seq(),
                    at: isoAt(),
                    status: 'done',
                  }),
                },
              ]
            } else {
              session.mode = 'build'
            }
          } else {
            ok = await waitMs(
              Math.max(12, Math.round(nextFrame.delayMs / speed)),
              controller.signal,
            )
            if (!ok || session.cancelled || controller.signal.aborted) return
          }

          const env = nextEnvelope(session, nextFrame)
          const nextUsed = Math.min(185_000, session.contextWindow.used_tokens + 680)
          const max = session.contextWindow.max_tokens ?? 200_000
          const limitTokens = Math.max(4_096, max - 4_096)
          session.contextWindow = {
            ...session.contextWindow,
            used_tokens: nextUsed,
            limit: limitTokens,
            available: Math.max(0, limitTokens - nextUsed),
            ratio: nextUsed / limitTokens,
            compact_at: Math.round(limitTokens * 0.9),
            window_known: true,
          }

          const isBlockingApproval =
            !nextFrame.isSubagent &&
            env.event.type === 'approval.requested' &&
            env.event.kind !== 'mode_switch'
          const stopsOnSettled =
            (!nextFrame.isSubagent && env.event.type === 'turn.ended') ||
            isBlockingApproval
          const shouldEmitContext =
            !nextFrame.isSubagent &&
            (stopsOnSettled ||
              env.event.type === 'tool.result' ||
              env.event.type === 'message')

          if (shouldEmitContext && stopsOnSettled) {
            const ctxEnv = nextEnvelope(session, {
              delayMs: 0,
              build: (seq, isoAt) => ({
                type: 'context',
                seq: seq(),
                at: isoAt(),
                tokens: nextUsed,
                window: max,
                limit: limitTokens,
                pressure: nextUsed / limitTokens,
                compact_at: Math.round(limitTokens * 0.9),
                window_known: true,
              }),
            })
            broadcastSessionEnvelope(session, ctxEnv, false)
          }

          if (isBlockingApproval) {
            session.waitingApproval = true
          }
          broadcastSessionEnvelope(session, env, Boolean(nextFrame.isSubagent))

          if (shouldEmitContext && !stopsOnSettled) {
            const ctxEnv = nextEnvelope(session, {
              delayMs: 0,
              build: (seq, isoAt) => ({
                type: 'context',
                seq: seq(),
                at: isoAt(),
                tokens: nextUsed,
                window: max,
                limit: limitTokens,
                pressure: nextUsed / limitTokens,
                compact_at: Math.round(limitTokens * 0.9),
                window_known: true,
              }),
            })
            broadcastSessionEnvelope(session, ctxEnv, false)
          }

          if (isBlockingApproval) {
            return
          }
        }
      } finally {
        session.pumping = false
        if (session.pumpAbort === controller) {
          session.pumpAbort = undefined
        }
      }
    })()
  }

  const buildInitialFrames = (
    session: ReplaySession,
    userPrompt: string,
  ): ScheduledFrame[] => {
    const scenario = session.scenario
    const base: ScheduledFrame[] = [
      {
        delayMs: 30,
        build: (seq, isoAt) => ({
          type: 'message',
          seq: seq(),
          at: isoAt(),
          role: 'user',
          content: userPrompt,
        }),
      },
      {
        delayMs: 40,
        build: (seq, isoAt) => ({
          type: 'turn.started',
          seq: seq(),
          at: isoAt(),
        }),
      },
    ]

    if (scenario === 'multi-agent-release') {
      const reply =
        'Release v1.4 passed all runtime checks. Both sub-agents verified SSE replay determinism (`?since` cursor integrity) and p99 Cold-Turn overhead at 0.31 ms across 500 concurrent streams. Ready to tag and publish.'
      return [
        ...base,
        {
          delayMs: 90,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_disc_1',
            name: 'context_builder__search_tools',
            arguments: { query: 'release audit benchmark git' },
          }),
        },
        {
          delayMs: 120,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_disc_1',
            name: 'context_builder__search_tools',
            status: 'completed',
            output: '{"matched":["git.inspect_tag","bench.read_metrics"]}',
          }),
        },
        {
          delayMs: 110,
          build: (seq, isoAt) => ({
            type: 'agent.started',
            seq: seq(),
            at: isoAt(),
            run: 'run_sec_01',
            agent: 'protocol-auditor',
            conversation: 'sub_auditor_01',
            task: 'Verify /v1 SSE sequence continuity & strict JSON decoders',
          }),
        },
        {
          delayMs: 90,
          build: (seq, isoAt) => ({
            type: 'agent.started',
            seq: seq(),
            at: isoAt(),
            run: 'run_bench_02',
            agent: 'bench-runner',
            conversation: 'sub_bench_02',
            task: 'Run 500-agent fan-out & measure p99 cold-turn overhead',
          }),
        },
        {
          delayMs: 140,
          isSubagent: true,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            conversation: 'sub_auditor_01',
            path: ['protocol-auditor#run_sec_01'],
            id: 'sub_call_1',
            name: 'git__inspect_contract',
            arguments: { suite: 'apiv1_events_test.go' },
          }),
        },
        {
          delayMs: 150,
          build: (seq, isoAt) => ({
            type: 'agent.progress',
            seq: seq(),
            at: isoAt(),
            run: 'run_sec_01',
            agent: 'protocol-auditor',
            conversation: 'sub_auditor_01',
            status: 'running',
            tool_calls: 1,
            duration_ms: 420,
            usage: { input_tokens: 1420, output_tokens: 210 },
            current_tool: 'git__inspect_contract',
          }),
        },
        {
          delayMs: 160,
          isSubagent: true,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            conversation: 'sub_bench_02',
            path: ['bench-runner#run_bench_02'],
            id: 'sub_call_2',
            name: 'bench__collect_p99',
            arguments: { concurrency: 500 },
          }),
        },
        {
          delayMs: 180,
          isSubagent: true,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            conversation: 'sub_auditor_01',
            path: ['protocol-auditor#run_sec_01'],
            id: 'sub_call_1',
            name: 'git__inspect_contract',
            status: 'completed',
            output: '{"passed":42,"failed":0}',
          }),
        },
        {
          delayMs: 140,
          build: (seq, isoAt) => ({
            type: 'agent.ended',
            seq: seq(),
            at: isoAt(),
            run: 'run_sec_01',
            agent: 'protocol-auditor',
            conversation: 'sub_auditor_01',
            status: 'completed',
            tool_calls: 1,
            duration_ms: 890,
            usage: { input_tokens: 2180, output_tokens: 390 },
            result: '42/42 contract tests green. Resume cursors verified.',
          }),
        },
        {
          delayMs: 180,
          isSubagent: true,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            conversation: 'sub_bench_02',
            path: ['bench-runner#run_bench_02'],
            id: 'sub_call_2',
            name: 'bench__collect_p99',
            status: 'completed',
            output: '{"p50_ms":0.14,"p99_ms":0.31,"active_streams":500}',
          }),
        },
        {
          delayMs: 140,
          build: (seq, isoAt) => ({
            type: 'agent.ended',
            seq: seq(),
            at: isoAt(),
            run: 'run_bench_02',
            agent: 'bench-runner',
            conversation: 'sub_bench_02',
            status: 'completed',
            tool_calls: 1,
            duration_ms: 1240,
            usage: { input_tokens: 1850, output_tokens: 310 },
            result: 'p50: 0.14 ms, p99: 0.31 ms at 500 concurrent streams.',
          }),
        },
        {
          delayMs: 110,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_summary_1',
            name: 'release__compile_digest',
            arguments: { tag: 'v1.4.0', channel: 'stable' },
          }),
        },
        {
          delayMs: 170,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_summary_1',
            name: 'release__compile_digest',
            status: 'completed',
            output: JSON.stringify({
              ui: 'citations',
              text: 'Compiled verified release digest from runtime test suite and benchmark run.',
              sources: [
                {
                  name: 'tidert/apiv1',
                  title: 'TideRT /v1 SSE Wire Specification',
                  url: 'https://tidert.com/docs',
                  description: '42/42 contract assertions passed on ?since and ?agents=all.',
                  date: 'v1.4.0',
                },
                {
                  name: 'tidert/bench',
                  title: '500-Stream Fan-Out Telemetry',
                  url: 'https://tidert.com/bench',
                  description: 'p99 orchestration overhead measured at 0.31 ms.',
                  date: 'eu-west-1',
                },
              ],
            }),
          }),
        },
        ...streamChunks(reply),
        {
          delayMs: 40,
          build: (seq, isoAt) => ({
            type: 'turn.ended',
            seq: seq(),
            at: isoAt(),
            status: 'done',
          }),
        },
      ]
    }

    if (scenario === 'auto-mode-switch') {
      session.mode = 'plan'
      const unifiedDiff = [
        '--- a/src/auth/middleware.ts',
        '+++ b/src/auth/middleware.ts',
        '@@ -14,7 +14,9 @@ export async function verifyBearer(req: Request) {',
        '   const claims = await verifySignature(token)',
        '-  if (!claims.sub) throw new AuthError("missing_subject")',
        '+  if (!claims.sub || claims.gen < await currentTokenGen(claims.sub)) {',
        '+    throw new AuthError("token_revoked")',
        '+  }',
        '   return claims',
        ' }',
      ].join('\n')

      return [
        ...base,
        {
          delayMs: 50,
          build: (seq, isoAt) => ({
            type: 'mode.changed',
            seq: seq(),
            at: isoAt(),
            mode: 'plan',
            label: 'Plan',
          }),
        },
        {
          delayMs: 70,
          build: (seq, isoAt) => ({
            type: 'thinking.delta',
            seq: seq(),
            at: isoAt(),
            text: 'Mapping bearer verification flow in src/auth/middleware.ts before transitioning to Build mode. ',
          }),
        },
        {
          delayMs: 90,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_mode_read_1',
            name: 'filesystem__read',
            tool: 'read',
            server: 'filesystem',
            arguments: { path: 'src/auth/middleware.ts' },
          }),
        },
        {
          delayMs: 120,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_mode_read_1',
            name: 'filesystem__read',
            tool: 'read',
            server: 'filesystem',
            status: 'completed',
            output: 'export async function verifyBearer(req: Request) { ... }',
          }),
        },
        {
          delayMs: 80,
          build: (seq, isoAt) => ({
            type: 'approval.requested',
            seq: seq(),
            at: isoAt(),
            id: 'appr_mode_plan_to_build',
            kind: 'mode_switch',
            action: 'change_mode',
            from: 'plan',
            to: 'build',
            from_label: 'Plan',
            to_label: 'Build',
            timeout_ms: 4200,
            reason: 'Architecture verified, switching to Build mode to apply patch',
          }),
        },
        {
          delayMs: 4200,
          isModeSwitchWindow: true,
          build: (seq, isoAt) => ({
            type: 'approval.resolved',
            seq: seq(),
            at: isoAt(),
            id: 'appr_mode_plan_to_build',
            decision: session.modeSwitchDecision === 'denied' ? 'denied' : 'approved',
          }),
        },
        {
          delayMs: 50,
          build: (seq, isoAt) => ({
            type: 'mode.changed',
            seq: seq(),
            at: isoAt(),
            mode: 'build',
            label: 'Build',
            reason: 'Architecture verified, switching to Build mode to apply patch',
          }),
        },
        {
          delayMs: 90,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_mode_edit_1',
            name: 'filesystem__edit',
            tool: 'edit',
            server: 'filesystem',
            arguments: { path: 'src/auth/middleware.ts' },
          }),
        },
        {
          delayMs: 130,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_mode_edit_1',
            name: 'filesystem__edit',
            tool: 'edit',
            server: 'filesystem',
            status: 'completed',
            diff: unifiedDiff,
            output: 'Updated src/auth/middleware.ts (+3, -1)',
          }),
        },
        {
          delayMs: 40,
          build: (seq, isoAt) => ({
            type: 'file.changed',
            seq: seq(),
            at: isoAt(),
            path: 'src/auth/middleware.ts',
            action: 'modified',
            size: 642,
          }),
        },
        ...streamChunks(
          'Switched automatically from Plan to Build mode and patched `src/auth/middleware.ts` to verify token generation counters.',
        ),
        {
          delayMs: 35,
          build: (seq, isoAt) => ({
            type: 'turn.ended',
            seq: seq(),
            at: isoAt(),
            status: 'done',
          }),
        },
      ]
    }

    if (scenario === 'coding-agent-workspace') {
      const unifiedDiff = [
        '--- a/src/auth/middleware.ts',
        '+++ b/src/auth/middleware.ts',
        '@@ -14,7 +14,9 @@ export async function verifyBearer(req: Request) {',
        '   const claims = await verifySignature(token)',
        '-  if (!claims.sub) throw new AuthError("missing_subject")',
        '+  if (!claims.sub || claims.gen < await currentTokenGen(claims.sub)) {',
        '+    throw new AuthError("token_revoked")',
        '+  }',
        '   return claims',
        ' }',
      ].join('\n')

      const withOpeningIntro = userPrompt.toLowerCase().includes('intro')

      return [
        ...base,
        ...(withOpeningIntro
          ? streamChunks(
              'Let me inspect src/auth/middleware.ts, apply the token generation guard, and run the test suite.',
            )
          : []),
        {
          delayMs: 45,
          build: (seq, isoAt) => ({
            type: 'thinking.delta',
            seq: seq(),
            at: isoAt(),
            text: 'Inspecting token generation counter in src/auth/middleware.ts before patching revocation check. ',
          }),
        },
        {
          delayMs: 55,
          build: (seq, isoAt) => ({
            type: 'thinking.delta',
            seq: seq(),
            at: isoAt(),
            text: 'Switching to build mode to apply minimal diff and run vitest.',
          }),
        },
        {
          delayMs: 40,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            goal: 'Enforce instant token generation check in auth middleware',
          }),
        },
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            todo: { id: 'td_1', title: 'Patch verifyBearer in src/auth/middleware.ts', status: 'in_progress' },
          }),
        },
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            todo: { id: 'td_2', title: 'Run auth unit test suite', status: 'pending' },
          }),
        },
        {
          delayMs: 40,
          build: (seq, isoAt) => ({
            type: 'mode.changed',
            seq: seq(),
            at: isoAt(),
            mode: 'build',
            label: 'Build',
          }),
        },
        {
          delayMs: 35,
          build: (seq, isoAt) => ({
            type: 'tool.progress',
            seq: seq(),
            at: isoAt(),
            id: 'call_fs_edit_1',
            name: 'filesystem__edit',
            server: 'filesystem',
            tool: 'edit',
            status: 'streaming',
            live_tokens: 42,
          }),
        },
        {
          delayMs: 140,
          build: (seq, isoAt) => ({
            type: 'tool.progress',
            seq: seq(),
            at: isoAt(),
            id: 'call_fs_edit_1',
            name: 'filesystem__edit',
            server: 'filesystem',
            tool: 'edit',
            status: 'streaming',
            detail: 'src/auth/middleware.ts',
            live_tokens: 184,
          }),
        },
        {
          delayMs: 140,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_fs_edit_1',
            name: 'filesystem__edit',
            server: 'filesystem',
            tool: 'edit',
            intent: 'Patch token revocation guard in src/auth/middleware.ts',
            arguments: { path: 'src/auth/middleware.ts' },
          }),
        },
        {
          delayMs: 120,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_fs_edit_1',
            name: 'filesystem__edit',
            server: 'filesystem',
            tool: 'edit',
            status: 'completed',
            duration_ms: 8,
            result: { path: 'src/auth/middleware.ts', bytes: 642 },
            diff: unifiedDiff,
          }),
        },
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'file.changed',
            seq: seq(),
            at: isoAt(),
            path: 'src/auth/middleware.ts',
            action: 'modified',
            size: 642,
          }),
        },
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            todo: { id: 'td_1', title: 'Patch verifyBearer in src/auth/middleware.ts', status: 'done' },
          }),
        },
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            todo: { id: 'td_2', title: 'Run auth unit test suite', status: 'in_progress' },
          }),
        },
        ...streamChunks(
          'Middleware patched with token generation check. Running the auth unit test suite now to verify revocation.',
          28,
          34,
        ),
        {
          delayMs: 180,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_bash_test_1',
            name: 'bash__exec',
            server: 'bash',
            tool: 'exec',
            intent: 'Run vitest on src/auth',
            arguments: { command: 'npx vitest run src/auth' },
          }),
        },
        {
          delayMs: 90,
          build: (seq, isoAt) => ({
            type: 'tool.progress',
            seq: seq(),
            at: isoAt(),
            id: 'call_bash_test_1',
            name: 'bash__exec',
            server: 'bash',
            tool: 'exec',
            detail: 'running vitest',
            output: ' RUN  v3.1.0 /workspace\n ✓ src/auth/middleware.test.ts (6 tests) 18ms\n',
            live_tokens: 34,
          }),
        },
        {
          delayMs: 90,
          build: (seq, isoAt) => ({
            type: 'tool.progress',
            seq: seq(),
            at: isoAt(),
            id: 'call_bash_test_1',
            name: 'bash__exec',
            server: 'bash',
            tool: 'exec',
            detail: 'collecting coverage',
            output: ' ✓ src/auth/rotation.test.ts (4 tests) 11ms\n Test Files  2 passed (2)\n',
            live_tokens: 68,
          }),
        },
        {
          delayMs: 70,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_bash_test_1',
            name: 'bash__exec',
            server: 'bash',
            tool: 'exec',
            status: 'completed',
            duration_ms: 340,
            output:
              ' RUN  v3.1.0 /workspace\n ✓ src/auth/middleware.test.ts (6 tests) 18ms\n ✓ src/auth/rotation.test.ts (4 tests) 11ms\n Test Files  2 passed (2)',
          }),
        },
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            todo: { id: 'td_2', title: 'Run auth unit test suite', status: 'done' },
          }),
        },
        ...streamChunks(
          'Updated `src/auth/middleware.ts` to verify `claims.gen` against `currentTokenGen(claims.sub)` on every request. All 10 auth and token-rotation tests pass.',
        ),
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'turn.ended',
            seq: seq(),
            at: isoAt(),
            status: 'done',
          }),
        },
      ]
    }

    if (scenario === 'tool-approval') {
      const approvalId = 'appr_mig_eu_01'
      session.resumeOnDecision = (input) => {
        const decision = 'decision' in input ? input.decision : 'approve'
        const reason = 'reason' in input ? input.reason : undefined
        if (decision === 'deny') {
          const msg = `Migration cancelled cleanly${reason ? ` (${reason})` : ''}. Cluster eu-west-1 remains on the current rate-limit policy.`
          return [
            {
              delayMs: 60,
              build: (seq, isoAt) => ({
                type: 'approval.resolved',
                seq: seq(),
                at: isoAt(),
                id: approvalId,
                decision: 'denied',
                reason,
              }),
            },
            ...streamChunks(msg),
            {
              delayMs: 30,
              build: (seq, isoAt) => ({
                type: 'turn.ended',
                seq: seq(),
                at: isoAt(),
                status: 'done',
              }),
            },
          ]
        }

        const msg =
          'Rate-limit migration applied on `eu-west-1` with zero dropped SSE connections. Live ingress cap is now 2,500 req/s per tenant.'
        const resolvedScope = decision === 'approve_always' ? ('session' as const) : undefined
        return [
          {
            delayMs: 60,
            build: (seq, isoAt) => ({
              type: 'approval.resolved',
              seq: seq(),
              at: isoAt(),
              id: approvalId,
              decision: 'approved',
              scope: resolvedScope,
              reason,
            }),
          },
          {
            delayMs: 120,
            build: (seq, isoAt) => ({
              type: 'tool.call',
              seq: seq(),
              at: isoAt(),
              id: 'call_apply_mig',
              name: 'cluster__apply_rate_policy',
              arguments: { cluster: 'eu-west-1', rps_limit: 2500, drain_sse: false },
            }),
          },
          {
            delayMs: 220,
            build: (seq, isoAt) => ({
              type: 'tool.result',
              seq: seq(),
              at: isoAt(),
              id: 'call_apply_mig',
              name: 'cluster__apply_rate_policy',
              status: 'completed',
              output: '{"cluster":"eu-west-1","active_streams_preserved":312,"rps_limit":2500}',
            }),
          },
          ...streamChunks(msg),
          {
            delayMs: 30,
            build: (seq, isoAt) => ({
              type: 'turn.ended',
              seq: seq(),
              at: isoAt(),
              status: 'done',
            }),
          },
        ]
      }

      return [
        ...base,
        {
          delayMs: 110,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_preflight',
            name: 'cluster__inspect_ingress',
            arguments: { cluster: 'eu-west-1' },
          }),
        },
        {
          delayMs: 160,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_preflight',
            name: 'cluster__inspect_ingress',
            status: 'completed',
            output: '{"cluster":"eu-west-1","current_rps":1000,"open_sse_streams":312}',
          }),
        },
        {
          delayMs: 100,
          build: (seq, isoAt) => ({
            type: 'approval.requested',
            seq: seq(),
            at: isoAt(),
            id: approvalId,
            kind: 'tool_call',
            action: 'cluster__apply_rate_policy',
            tool: 'apply_rate_policy',
            server: 'cluster',
            call_id: 'call_apply_mig',
            risk: 'high',
            reason: 'Mutates live cluster ingress quotas on eu-west-1.',
            guard: {
              rule: 'prod-cluster-mutation',
              message: {
                en: 'Production ingress mutations require explicit approval.',
                fr: 'Toute modification de quota de production requiert une autorisation explicite.',
              },
            },
            card: 'Update production tenant ingress policy on eu-west-1 while preserving 312 open SSE streams.\n- Snapshot current gateway quota table\n- Raise tenant ceiling from 1,000 to 2,500 req/s\n- Verify zero stream disconnects over 30s window\n- Commit audit receipt to runtime ledger',
            params: {
              title: 'Production Rate-Limit Rollout (eu-west-1)',
              description:
                'Applies the 2,500 req/s tenant policy without dropping active /v1 event streams.',
              command: 'tided cluster rate-policy apply --cluster eu-west-1 --rps 2500 --preserve-sse',
              cluster: 'eu-west-1',
              rps_limit: 2500,
            },
          }),
        },
      ]
    }

    if (scenario === 'multi-plan-review') {
      const plan1Id = `appr_plan_${session.id}_v1`
      let activePlanId = plan1Id
      let nextVersionNum = 2

      const buildApprovedBuildFrames = (
        approvedPlanId: string,
        editedMarkdown: string | undefined,
        targetMode: string,
      ): ScheduledFrame[] => [
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'mode.changed',
            seq: seq(),
            at: isoAt(),
            mode: targetMode,
            label: targetMode === 'build' ? 'Build' : targetMode,
          }),
        },
        {
          delayMs: 40,
          build: (seq, isoAt) => ({
            type: 'approval.resolved',
            seq: seq(),
            at: isoAt(),
            id: approvedPlanId,
            decision: 'approved',
            reason: editedMarkdown,
          }),
        },
        {
          delayMs: 60,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            goal: 'Implement SQLite WAL session store and refresh token rotation',
            todo: {
              id: 'p_todo_1',
              title: 'Create SQLite WAL session table and index',
              status: 'in_progress',
            },
          }),
        },
        {
          delayMs: 55,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            todo: {
              id: 'p_todo_2',
              title: 'Enforce generation checks in verifyBearer',
              status: 'pending',
            },
          }),
        },
        {
          delayMs: 90,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_plan_edit_1',
            name: 'filesystem__edit',
            server: 'filesystem',
            tool: 'edit',
            arguments: { path: 'src/auth/middleware.ts' },
          }),
        },
        {
          delayMs: 110,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_plan_edit_1',
            name: 'filesystem__edit',
            server: 'filesystem',
            tool: 'edit',
            status: 'completed',
            duration_ms: 48,
            output: 'Edited src/auth/middleware.ts',
            diff: [
              '--- a/src/auth/middleware.ts',
              '+++ b/src/auth/middleware.ts',
              '@@ -14,7 +14,9 @@ export async function verifyBearer(req: Request) {',
              '   const claims = await verifySignature(token)',
              '-  if (!claims.sub) throw new AuthError("missing_subject")',
              '+  if (!claims.sub || claims.gen < await currentSqliteTokenGen(claims.sub)) {',
              '+    throw new AuthError("token_revoked")',
              '+  }',
              '   return claims',
              ' }',
            ].join('\n'),
          }),
        },
        {
          delayMs: 35,
          build: (seq, isoAt) => ({
            type: 'file.changed',
            seq: seq(),
            at: isoAt(),
            path: 'src/auth/middleware.ts',
            action: 'modified',
            size: 1420,
          }),
        },
        {
          delayMs: 40,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            todo: { id: 'p_todo_1', title: 'Create SQLite WAL session table and index', status: 'done' },
          }),
        },
        {
          delayMs: 40,
          build: (seq, isoAt) => ({
            type: 'plan.updated',
            seq: seq(),
            at: isoAt(),
            todo: { id: 'p_todo_2', title: 'Enforce generation checks in verifyBearer', status: 'done' },
          }),
        },
        ...streamChunks(
          editedMarkdown
            ? 'Approved plan executed in Build mode (including your custom Markdown edits). Updated `src/auth/middleware.ts` to validate token generation against the embedded SQLite WAL store.'
            : 'Approved plan executed in Build mode. Updated `src/auth/middleware.ts` to validate token generation against the embedded SQLite WAL store.',
        ),
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'turn.ended',
            seq: seq(),
            at: isoAt(),
            status: 'done',
          }),
        },
      ]

      const armPlanDecision = () => {
        session.resumeOnDecision = (input) => {
          if ('decision' in input && input.decision === 'deny') {
            const feedback = input.reason || 'Use embedded SQLite WAL instead of Redis.'
            const prevPlanId = activePlanId
            const revisedId = `appr_plan_${session.id}_v${String(nextVersionNum)}`
            const revisedVersion = nextVersionNum
            activePlanId = revisedId
            nextVersionNum += 1
            armPlanDecision()

            if (revisedVersion === 2) {
              return [
                {
                  delayMs: 40,
                  build: (seq, isoAt) => ({
                    type: 'approval.resolved',
                    seq: seq(),
                    at: isoAt(),
                    id: prevPlanId,
                    decision: 'denied',
                    reason: feedback,
                  }),
                },
                {
                  delayMs: 65,
                  build: (seq, isoAt) => ({
                    type: 'tool.call',
                    seq: seq(),
                    at: isoAt(),
                    id: 'call_plan_read_2',
                    name: 'filesystem__read',
                    server: 'filesystem',
                    tool: 'read',
                    arguments: { path: 'src/db/sqlite.ts' },
                  }),
                },
                {
                  delayMs: 75,
                  build: (seq, isoAt) => ({
                    type: 'tool.result',
                    seq: seq(),
                    at: isoAt(),
                    id: 'call_plan_read_2',
                    name: 'filesystem__read',
                    server: 'filesystem',
                    tool: 'read',
                    status: 'completed',
                    duration_ms: 11,
                    output: 'export const db = openSqliteWal("tide.db")',
                  }),
                },
                {
                  delayMs: 80,
                  build: (seq, isoAt) => ({
                    type: 'approval.requested',
                    seq: seq(),
                    at: isoAt(),
                    id: revisedId,
                    kind: 'question',
                    response_type: 'plan',
                    action: 'ask_user',
                    question: 'SQLite WAL Session Store & Token Rotation',
                    content: [
                      '## Architecture Overview',
                      'Replace external Redis state with the existing embedded **SQLite WAL** connection (`src/db/sqlite.ts`) so single-binary deployments stay 100% zero-dependency.',
                      '',
                      '> [!IMPORTANT] Zero-Dependency Local & Edge Runtime',
                      '> Using prepared statements in SQLite WAL mode keeps p99 verification under `0.04 ms` while preserving instant single-process startup.',
                      '',
                      '## Request & Rotation Flow',
                      '```mermaid',
                      'sequenceDiagram',
                      '  participant C as Client (/v1)',
                      '  participant M as verifyBearer',
                      '  participant DB as SQLite WAL',
                      '  C->>M: Authorization: Bearer eut_...',
                      '  M->>DB: SELECT gen, status FROM auth_sessions',
                      '  alt claims.gen < row.gen',
                      '    M-->>C: 401 token_revoked',
                      '  else valid generation',
                      '    M-->>C: 200 OK (stream events)',
                      '  end',
                      '```',
                      '',
                      '## Affected Files & Schema Impact',
                      '| Module | Change | State Type | Target p99 |',
                      '| :--- | :--- | :---: | ---: |',
                      '| `src/db/sqlite.ts` | Create `auth_sessions` WAL table & index | `\'ready\' \\| \'migrating\'` | `0.02 ms` |',
                      '| `src/auth/middleware.ts` | Validate `claims.gen` on every `/v1` call | `\'active\' \\| \'revoked\'` | `0.04 ms` |',
                      '| `src/auth/middleware.test.ts` | Replay, rotation & revocation suite | `12 assertions` | `< 15 ms` |',
                      '',
                      '## Latency Benchmark Projection',
                      '```chart',
                      JSON.stringify({
                        type: 'bar',
                        title: 'p99 Auth Verification Latency',
                        subtitle: 'Lower is better (microseconds)',
                        unit: 'us',
                        labels: ['Redis TCP', 'Postgres Pool', 'SQLite WAL'],
                        series: [
                          { name: 'Cold', values: [920, 1450, 85] },
                          { name: 'Warm p99', values: [410, 680, 38] },
                        ],
                      }),
                      '```',
                      '',
                      '## SQL Migration & Patch Preview',
                      '```sql migrations/004_auth_sessions.sql',
                      'PRAGMA journal_mode = WAL;',
                      'CREATE TABLE IF NOT EXISTS auth_sessions (',
                      '  sub TEXT PRIMARY KEY,',
                      '  gen INTEGER NOT NULL DEFAULT 0,',
                      '  expires_at INTEGER NOT NULL',
                      ');',
                      '```',
                      '',
                      '## Verification Checklist',
                      '- [x] Audit existing `verifyBearer` token claims parser',
                      '- [ ] Add `auth_sessions` migration & prepared lookup',
                      '- [ ] Run `bun test src/auth/middleware.test.ts` (`401 token_revoked`)',
                    ].join('\n'),
                    steps: [
                      {
                        title: 'Migrate SQLite WAL auth_sessions schema',
                        detail: 'Add prepared statement for sub -> gen lookup in src/db/sqlite.ts',
                      },
                      {
                        title: 'Enforce token generation check in verifyBearer',
                        detail: 'Reject stale JWT generations in src/auth/middleware.ts',
                      },
                      {
                        title: 'Verify rotation and revocation unit tests',
                        detail: 'Run src/auth/middleware.test.ts',
                      },
                    ],
                  }),
                },
              ]
            }

            return [
              {
                delayMs: 40,
                build: (seq, isoAt) => ({
                  type: 'approval.resolved',
                  seq: seq(),
                  at: isoAt(),
                  id: prevPlanId,
                  decision: 'denied',
                  reason: feedback,
                }),
              },
              {
                delayMs: 90,
                build: (seq, isoAt) => ({
                  type: 'approval.requested',
                  seq: seq(),
                  at: isoAt(),
                  id: revisedId,
                  kind: 'question',
                  response_type: 'plan',
                  action: 'ask_user',
                  question: `SQLite WAL Session Store (v${String(revisedVersion)} Revised)`,
                  content: [
                    '## Context & Revision',
                    `Updated blueprint incorporating developer feedback: **${feedback}**.`,
                    '',
                    '## Affected Files',
                    '- `src/db/sqlite.ts` - Embedded SQLite WAL connection & schema migration',
                    '- `src/auth/middleware.ts` - Constant-time token generation lookup',
                    '- `src/auth/middleware.test.ts` - Concurrency & revocation unit tests',
                    '',
                    '## Implementation Steps',
                    '1. Initialize `sessions_v2` table in WAL mode with `busy_timeout = 5000`.',
                    '2. Apply requested adjustment: ' + feedback,
                    '3. Verify all unit tests pass without external services.',
                  ].join('\n'),
                  steps: [
                    {
                      title: 'Initialize SQLite WAL sessions_v2 table',
                      detail: 'Configure busy_timeout and generation index',
                    },
                    {
                      title: 'Apply requested revision in middleware',
                      detail: feedback,
                    },
                    {
                      title: 'Run auth revocation test suite',
                      detail: 'Verify zero regressions',
                    },
                  ],
                }),
              },
            ]
          }

          const edited =
            'answer' in input && input.answer ? input.answer : undefined
          const targetMode =
            'mode' in input && input.mode ? input.mode : 'build'
          session.mode = targetMode
          return buildApprovedBuildFrames(activePlanId, edited, targetMode)
        }
      }

      armPlanDecision()
      session.mode = 'plan'

      return [
        ...base,
        {
          delayMs: 25,
          build: (seq, isoAt) => ({
            type: 'mode.changed',
            seq: seq(),
            at: isoAt(),
            mode: 'plan',
            label: 'Plan',
          }),
        },
        {
          delayMs: 65,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_plan_read_1',
            name: 'filesystem__read',
            server: 'filesystem',
            tool: 'read',
            arguments: { path: 'src/auth/middleware.ts' },
          }),
        },
        {
          delayMs: 75,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_plan_read_1',
            name: 'filesystem__read',
            server: 'filesystem',
            tool: 'read',
            status: 'completed',
            duration_ms: 14,
            output: 'export async function verifyBearer(req: Request) { ... }',
          }),
        },
        {
          delayMs: 60,
          build: (seq, isoAt) => ({
            type: 'approval.requested',
            seq: seq(),
            at: isoAt(),
            id: plan1Id,
            kind: 'question',
            response_type: 'plan',
            action: 'ask_user',
            question: 'Redis Token Rotation & Revocation Cache',
            content: [
              '## Objective',
              'Enforce refresh-token generation numbers across API replicas.',
              '',
              '> [!WARNING] External Infrastructure Dependency',
              '> This initial topology introduces an external `Redis 7` cluster requirement for local developers.',
              '',
              '## Topology Diagram',
              '```mermaid',
              'flowchart LR',
              '  Client["Client (/v1)"] --> Auth["verifyBearer"]',
              '  Auth --> Redis[("Redis Cluster")]',
              '  Auth --> Store[("Primary DB")]',
              '```',
              '',
              '## Proposed Changes',
              '| File | Responsibility | Risk |',
              '| :--- | :--- | :---: |',
              '| `src/cache/redis.ts` | Connection pool & retry backoff | Medium |',
              '| `src/auth/middleware.ts` | Compare `claims.gen` against `session:gen:{sub}` | High |',
            ].join('\n'),
            steps: [
              { title: 'Add Redis client wrapper', detail: 'src/cache/redis.ts' },
              { title: 'Check generation counter in verifyBearer', detail: 'src/auth/middleware.ts' },
            ],
          }),
        },
      ]
    }

    if (scenario === 'ask-user-question') {
      const questionId = 'appr_question_db_01'
      session.resumeOnDecision = (input) => {
        if ('decision' in input && input.decision === 'deny') {
          return [
            {
              delayMs: 50,
              build: (seq, isoAt) => ({
                type: 'approval.resolved',
                seq: seq(),
                at: isoAt(),
                id: questionId,
                decision: 'denied',
              }),
            },
            ...streamChunks(
              'Skipped storage selection. Defaulting to embedded SQLite WAL mode for local single-node startup.',
            ),
            {
              delayMs: 30,
              build: (seq, isoAt) => ({
                type: 'turn.ended',
                seq: seq(),
                at: isoAt(),
                status: 'done',
              }),
            },
          ]
        }

        const chosen =
          ('answer' in input ? input.answer : 'reason' in input ? input.reason : undefined) ||
          'PostgreSQL 16 (HA)'
        return [
          {
            delayMs: 50,
            build: (seq, isoAt) => ({
              type: 'approval.resolved',
              seq: seq(),
              at: isoAt(),
              id: questionId,
              decision: 'answered',
              reason: chosen,
            }),
          },
          {
            delayMs: 120,
            build: (seq, isoAt) => ({
              type: 'tool.call',
              seq: seq(),
              at: isoAt(),
              id: 'call_gen_cfg',
              name: 'config__generate_storage',
              arguments: { backend: chosen },
            }),
          },
          {
            delayMs: 170,
            build: (seq, isoAt) => ({
              type: 'tool.result',
              seq: seq(),
              at: isoAt(),
              id: 'call_gen_cfg',
              name: 'config__generate_storage',
              status: 'completed',
              output: JSON.stringify({
                ui: 'code',
                filename: 'tide.runtime.yaml',
                language: 'sh',
                code: `# Generated TideRT storage profile\nstorage:\n  backend: "${chosen}"\n  event_retention: "30d"\n  strict_replay_cursor: true`,
              }),
            }),
          },
          ...streamChunks(
            `Storage profile generated for **${chosen}**. Durable event replay and approval state checkpoints are enabled out of the box.`,
          ),
          {
            delayMs: 30,
            build: (seq, isoAt) => ({
              type: 'turn.ended',
              seq: seq(),
              at: isoAt(),
              status: 'done',
            }),
          },
        ]
      }

      return [
        ...base,
        {
          delayMs: 90,
          build: (seq, isoAt) => ({
            type: 'approval.requested',
            seq: seq(),
            at: isoAt(),
            id: questionId,
            kind: 'question',
            action: 'ask_user',
            question: 'Which persistence backend should TideRT use for durable event logs?',
            card: 'Every turn, tool call, and approval checkpoint is persisted for instant ?since replay.',
            choices: [
              'PostgreSQL 16 (Multi-replica HA)',
              'SQLite WAL (Single-binary self-hosted)',
              'Turso / libSQL Edge',
            ],
            allow_custom: true,
            placeholder: 'Custom DSN or storage adapter...',
            params: { topic: 'storage_backend' },
          }),
        },
      ]
    }

    if (scenario === 'generative-tools') {
      const clientApprovalId = 'appr_client_theme_01'
      session.resumeOnDecision = (input) => {
        const denied =
          ('decision' in input && input.decision === 'deny') ||
          ('error' in input && Boolean(input.error))
        const themeReport =
          'output' in input && input.output !== undefined
            ? JSON.stringify(input.output)
            : 'reason' in input && input.reason
              ? input.reason
              : '{"viewport":"desktop"}'
        return [
          {
            delayMs: 45,
            build: (seq, isoAt) => ({
              type: 'approval.resolved',
              seq: seq(),
              at: isoAt(),
              id: clientApprovalId,
              decision: denied ? 'denied' : 'approved',
              reason: themeReport,
            }),
          },
          {
            delayMs: 65,
            build: (seq, isoAt) => ({
              type: 'widget.updated',
              seq: seq(),
              at: isoAt(),
              id: 'release-health-widget',
              kind: 'dashboard',
              state: {
                type: 'card',
                title: 'Regional Edge Health',
                subtitle: 'Live /v1 telemetry snapshot',
                children: [
                  {
                    type: 'row',
                    children: [
                      { type: 'metric', label: 'p99 Cold Turn', value: '0.31 ms', delta: '-12%' },
                      { type: 'metric', label: 'Active Streams', value: 500, delta: '100% healthy' },
                    ],
                  },
                  {
                    type: 'progress',
                    label: 'Rollout saturation (eu-west-1)',
                    value: 92,
                    max: 100,
                  },
                ],
              },
            }),
          },
          {
            delayMs: 110,
            build: (seq, isoAt) => ({
              type: 'tool.call',
              seq: seq(),
              at: isoAt(),
              id: 'call_diff_1',
              name: 'workspace__propose_patch',
              arguments: { path: 'app/api/tide/[...tide]/route.ts' },
            }),
          },
          {
            delayMs: 160,
            build: (seq, isoAt) => ({
              type: 'tool.result',
              seq: seq(),
              at: isoAt(),
              id: 'call_diff_1',
              name: 'workspace__propose_patch',
              status: 'completed',
              output: JSON.stringify({
                ui: 'diff',
                filename: 'app/api/tide/[...tide]/route.ts',
                language: 'ts',
                diff: [
                  { kind: 'context', text: 'export const runtime = "nodejs"' },
                  { kind: 'remove', text: 'const AGENTS_STREAM = ""' },
                  { kind: 'add', text: 'const AGENTS_STREAM = "all"' },
                  { kind: 'context', text: 'export const { GET, POST, PUT, PATCH, DELETE } = createTideProxyHandler()' },
                ],
              }),
            }),
          },
          {
            delayMs: 110,
            build: (seq, isoAt) => ({
              type: 'tool.call',
              seq: seq(),
              at: isoAt(),
              id: 'call_weather_1',
              name: 'telemetry__datacenter_weather',
              arguments: { region: 'Paris (eu-west-3)' },
            }),
          },
          {
            delayMs: 160,
            build: (seq, isoAt) => ({
              type: 'tool.result',
              seq: seq(),
              at: isoAt(),
              id: 'call_weather_1',
              name: 'telemetry__datacenter_weather',
              status: 'completed',
              output: JSON.stringify({
                ui: 'weather',
                title: 'Paris · eu-west-3',
                time: '14:00',
                condition: 'sunny',
                temperature: 69,
                precipitation: 5,
                humidity: 44,
                wind: 8,
                defaultUnit: 'C',
                hours: [
                  { time: '09:00', temperature: 62, precipitation: 5, wind: 6, condition: 'partly-sunny' },
                  { time: '12:00', temperature: 67, precipitation: 0, wind: 8, condition: 'sunny' },
                  { time: '15:00', temperature: 70, precipitation: 5, wind: 9, condition: 'sunny' },
                  { time: '18:00', temperature: 65, precipitation: 10, wind: 7, condition: 'cloudy-day' },
                  { time: '21:00', temperature: 59, precipitation: 5, wind: 5, condition: 'clear-night' },
                ],
              }),
            }),
          },
          ...streamChunks(
            `Patch prepared and browser context verified via \`client_tool\` (${themeReport}). Both the unified diff and regional card are rendered directly from \`tool.result\` events.`,
          ),
          {
            delayMs: 30,
            build: (seq, isoAt) => ({
              type: 'turn.ended',
              seq: seq(),
              at: isoAt(),
              status: 'done',
            }),
          },
        ]
      }

      return [
        ...base,
        {
          delayMs: 85,
          build: (seq, isoAt) => ({
            type: 'approval.requested',
            seq: seq(),
            at: isoAt(),
            id: clientApprovalId,
            kind: 'client_tool',
            action: 'ui.inspect_viewport',
            params: { includeTheme: true },
          }),
        },
      ]
    }

    // error-recovery
    errorAttemptCounter += 1
    if (errorAttemptCounter % 2 === 1) {
      return [
        ...base,
        {
          delayMs: 100,
          build: (seq, isoAt) => ({
            type: 'tool.call',
            seq: seq(),
            at: isoAt(),
            id: 'call_telemetry_fail',
            name: 'metrics__query_upstream',
            arguments: { window: '90d' },
          }),
        },
        {
          delayMs: 160,
          build: (seq, isoAt) => ({
            type: 'tool.result',
            seq: seq(),
            at: isoAt(),
            id: 'call_telemetry_fail',
            name: 'metrics__query_upstream',
            status: 'errored',
            error: 'upstream endpoint timed out after 5000ms',
          }),
        },
        {
          delayMs: 80,
          build: (seq, isoAt) => ({
            type: 'error',
            seq: seq(),
            at: isoAt(),
            code: 'provider_timeout',
            message: 'Upstream model provider timed out before emitting tokens. Safe to retry.',
            retryable: true,
          }),
        },
        {
          delayMs: 30,
          build: (seq, isoAt) => ({
            type: 'turn.ended',
            seq: seq(),
            at: isoAt(),
            status: 'errored',
          }),
        },
      ]
    }

    return [
      ...base,
      {
        delayMs: 90,
        build: (seq, isoAt) => ({
          type: 'tool.call',
          seq: seq(),
          at: isoAt(),
          id: 'call_telemetry_ok',
          name: 'metrics__query_upstream',
          arguments: { window: '90d', replica: 'secondary' },
        }),
      },
      {
        delayMs: 150,
        build: (seq, isoAt) => ({
          type: 'tool.result',
          seq: seq(),
          at: isoAt(),
          id: 'call_telemetry_ok',
          name: 'metrics__query_upstream',
          status: 'completed',
          output: '{"p50_ms":0.15,"p99_ms":0.33,"uptime":"99.99%"}',
        }),
      },
      ...streamChunks(
        'Recovered cleanly on retry using secondary replica. Quarterly p99 runtime latency is 0.33 ms at 99.99% availability.',
      ),
      {
        delayMs: 30,
        build: (seq, isoAt) => ({
          type: 'turn.ended',
          seq: seq(),
          at: isoAt(),
          status: 'done',
        }),
      },
    ]
  }

  let mockDiffReviewed = false
  let mockUserSkills: TideUserSkill[] = [
    {
      name: 'security-audit',
      description: 'Check modified endpoints for auth bypasses, SQLi, and secret leaks',
      instructions: 'Inspect every modified handler, verify ownership checks, and list concrete tests.',
      updated_at: new Date().toISOString(),
    },
  ]
  const mockPinsByConv = new Map<string, TideMessagePin[]>()
  const mockUploadedBlobs = new Map<string, Blob>()
  let mockConnectors: TideConnectorRecord[] = [
    {
      id: 'github',
      kind: 'mcp',
      provider: 'github',
      mode: 'oauth2',
      required: true,
      status: 'disconnected',
    },
    {
      id: 'linear',
      kind: 'mcp',
      provider: 'linear',
      mode: 'token_deposit',
      required: false,
      status: 'connected',
    },
  ]
  let mockSnippets: TidePromptSnippet[] = [
    {
      id: 'snp_security_diff',
      title: 'Security & Race Audit',
      body: 'Audit the current workspace diff for auth bypasses, race conditions, and missing error checks.',
      tags: ['security', 'review'],
      updated_at: new Date().toISOString(),
    },
    {
      id: 'snp_test_triage',
      title: 'Run & Triage Tests',
      body: 'Run the unit test suite, isolate any failing assertion, and propose a minimal fix.',
      tags: ['tests'],
      updated_at: new Date().toISOString(),
    },
  ]
  const mockKnowledgeBases: TideKnowledgeBase[] = [
    {
      id: 'kb_architecture',
      name: 'Architecture & Protocol Specs',
      created_at: new Date().toISOString(),
    },
  ]
  let mockKnowledgeDocs: TideKnowledgeDocument[] = [
    {
      id: 'doc_apiv1_spec',
      name: 'api-v1-wire-contract.md',
      status: 'indexed',
      size: 18_420,
    },
    {
      id: 'doc_anytok_guide',
      name: 'https://docs.example.com/context-window',
      url: 'https://docs.example.com/context-window',
      status: 'indexed',
    },
  ]

  let mockMe: TideMeProfile = {
    kind: 'project',
    client_token: true,
    user: {
      id: 'paul',
      name: 'Paul',
      email: 'paul@tidert.dev',
      plan: 'pro',
      claims: {
        provider: 'github',
        handle: 'paul',
      },
    },
    timezone: 'Europe/Paris',
    locale: 'fr',
  }

  return {
    mode: 'replay',

    async getMe() {
      return mockMe
    },

    async patchMe(input) {
      mockMe = {
        ...mockMe,
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
      }
      return mockMe
    },

    setScenario(scenario) {
      activeScenario = scenario
      mockDiffReviewed = false
    },

    getScenario() {
      return activeScenario
    },

    async listAgents() {
      return DEMO_AGENTS
    },

    async getAgent(agentId) {
      const matched = DEMO_AGENTS.find((item) => item.id === agentId)
      if (matched) return matched
      return {
        ...DEMO_AGENTS[0]!,
        id: agentId,
        name: agentId === 'tidecode' ? 'Nzela Code' : DEMO_AGENTS[0]!.name,
      }
    },

    async inspectLocalWorkspace(workdir) {
      const resolved = workdir?.trim() || '/workspace/demo-repo'
      const clean = resolved.replace(/\/+$/, '') || '/'
      const name = clean.split('/').at(-1) || 'demo-repo'
      const parentIdx = clean.lastIndexOf('/')
      const parent = parentIdx > 0 ? clean.slice(0, parentIdx) : parentIdx === 0 && clean !== '/' ? '/' : ''
      return {
        workdir: clean,
        name,
        parent,
        home: '/workspace',
        is_project: true,
        git: {
          is_repo: true,
          branch: 'main',
          head: '723feaf',
          root: clean,
        },
        directories: [
          {
            name: 'src',
            path: `${clean === '/' ? '' : clean}/src`,
            is_git_repo: false,
            is_project: false,
          },
          {
            name: 'test',
            path: `${clean === '/' ? '' : clean}/test`,
            is_git_repo: false,
            is_project: false,
          },
        ],
      }
    },

    async initLocalWorkspaceGit(workdir) {
      const clean = workdir.trim().replace(/\/+$/, '') || '/workspace/demo-repo'
      return {
        workdir: clean,
        initialized: true,
        git: {
          is_repo: true,
          branch: 'main',
          root: clean,
        },
      }
    },

    async listLocalWorkspaceFiles(_workdir, q) {
      const files = [
        { path: 'src/auth/middleware.ts', name: 'middleware.ts', size: 642 },
        { path: 'src/auth/tokens.ts', name: 'tokens.ts', size: 518 },
        { path: 'src/routes/session.ts', name: 'session.ts', size: 840 },
        { path: 'test/rotation.test.ts', name: 'rotation.test.ts', size: 1280 },
        { path: 'package.json', name: 'package.json', size: 312 },
        { path: 'tide.runtime.yaml', name: 'tide.runtime.yaml', size: 390 },
      ]
      const needle = q?.trim().toLowerCase()
      return {
        files: needle
          ? files.filter((item) => item.path.toLowerCase().includes(needle))
          : files,
        git: {
          is_repo: true,
          branch: 'main',
          head: '723feaf',
        },
      }
    },

    async readLocalWorkspaceFile(_workdir, path) {
      if (path.includes('middleware')) {
        return {
          path,
          content: [
            'import { AuthError, currentTokenGen, verifySignature } from "./tokens"',
            '',
            'export async function verifyBearer(req: Request) {',
            '  const header = req.headers.get("authorization") ?? ""',
            '  const token = header.replace(/^Bearer\\s+/i, "")',
            '  const claims = await verifySignature(token)',
            '  if (!claims.sub || claims.gen < await currentTokenGen(claims.sub)) {',
            '    throw new AuthError("token_revoked")',
            '  }',
            '  return claims',
            '}',
          ].join('\n'),
          size: 642,
        }
      }
      return {
        path,
        content: `# Workspace file: ${path}\nexport const ready = true\n`,
        size: 128,
      }
    },

    async listWorkspaceFiles() {
      return [
        { path: 'src/auth/middleware.ts', name: 'middleware.ts', size: 642, lastAction: 'modified' },
        { path: 'src/auth/tokens.ts', name: 'tokens.ts', size: 518 },
        { path: 'src/routes/session.ts', name: 'session.ts', size: 840 },
        { path: 'test/rotation.test.ts', name: 'rotation.test.ts', size: 1280, lastAction: 'created' },
        { path: 'package.json', name: 'package.json', size: 312 },
        { path: 'tide.runtime.yaml', name: 'tide.runtime.yaml', size: 390 },
      ]
    },

    async readWorkspaceFile(_conversationId, path) {
      if (path.includes('middleware')) {
        return {
          path,
          content: [
            'import { AuthError, currentTokenGen, verifySignature } from "./tokens"',
            '',
            'export async function verifyBearer(req: Request) {',
            '  const header = req.headers.get("authorization") ?? ""',
            '  const token = header.replace(/^Bearer\\s+/i, "")',
            '  const claims = await verifySignature(token)',
            '  if (!claims.sub || claims.gen < await currentTokenGen(claims.sub)) {',
            '    throw new AuthError("token_revoked")',
            '  }',
            '  return claims',
            '}',
          ].join('\n'),
          size: 642,
        }
      }
      return {
        path,
        content: `# Workspace file: ${path}\nexport const ready = true\n`,
        size: 128,
      }
    },

    async writeWorkspaceFile() {
      mockDiffReviewed = false
    },

    async workspaceFileOp() {
      mockDiffReviewed = false
    },

    async listQueue() {
      return []
    },

    async deleteQueueEntry() {},

    async listTasks() {
      return []
    },

    async cancelTask() {},

    async getMemory() {
      return {
        entries: {
          architecture: 'Zero-SDK /v1 HTTP + SSE client protocol',
          test_runner: 'vitest',
        },
        facts: ['Prefer minimal unified diffs and deterministic SSE sequence replay.'],
        goal: 'Enforce instant token generation check in auth middleware',
        todos: [],
      }
    },

    async postFeedback() {},

    async listPins(conversationId) {
      return mockPinsByConv.get(conversationId) ?? []
    },

    async postPin(conversationId, input) {
      const prev = mockPinsByConv.get(conversationId) ?? []
      if (input.pinned) {
        mockPinsByConv.set(conversationId, [
          {
            message_id: input.message_id,
            text: input.text,
            author: input.author ?? 'assistant',
            message_ts: input.message_ts,
            pinned_at: new Date().toISOString(),
          },
          ...prev.filter((item) => item.message_id !== input.message_id),
        ])
      } else {
        mockPinsByConv.set(
          conversationId,
          prev.filter((item) => item.message_id !== input.message_id),
        )
      }
    },

    async listSkills() {
      return mockUserSkills
    },

    async getSkill(_agentId, skillName) {
      const found = mockUserSkills.find((item) => item.name === skillName.toLowerCase())
      if (!found) throw new Error(`Skill ${skillName} not found`)
      return found
    },

    async putSkill(_agentId, skillName, input) {
      const normalized = skillName.toLowerCase()
      const saved: TideUserSkill = {
        name: normalized,
        description: input.description,
        instructions: input.instructions,
        updated_at: new Date().toISOString(),
      }
      const idx = mockUserSkills.findIndex((item) => item.name === normalized)
      mockUserSkills =
        idx >= 0
          ? mockUserSkills.map((item, i) => (i === idx ? saved : item))
          : [...mockUserSkills, saved]
      return saved
    },

    async deleteSkill(_agentId, skillName) {
      const normalized = skillName.toLowerCase()
      mockUserSkills = mockUserSkills.filter((item) => item.name !== normalized)
    },

    async listConnectors() {
      return mockConnectors
    },

    async connectConnector(_agentId, connectorId, input) {
      if (input?.access_token) {
        mockConnectors = mockConnectors.map((item) =>
          item.id === connectorId ? { ...item, status: 'connected' } : item,
        )
        return { id: connectorId, status: 'connected' }
      }
      mockConnectors = mockConnectors.map((item) =>
        item.id === connectorId ? { ...item, status: 'connected' } : item,
      )
      return {
        id: connectorId,
        status: 'connected',
      }
    },

    async disconnectConnector(_agentId, connectorId) {
      mockConnectors = mockConnectors.map((item) =>
        item.id === connectorId ? { ...item, status: 'disconnected' } : item,
      )
    },

    async listSnippets() {
      return mockSnippets
    },

    async putSnippet(agentId, snippetId, input) {
      const saved: TidePromptSnippet = {
        id: snippetId,
        app_id: agentId,
        title: input.title,
        body: input.body,
        emoji: input.emoji,
        tags: input.tags,
        updated_at: new Date().toISOString(),
      }
      const idx = mockSnippets.findIndex((item) => item.id === snippetId)
      mockSnippets =
        idx >= 0
          ? mockSnippets.map((item, i) => (i === idx ? saved : item))
          : [saved, ...mockSnippets]
      return saved
    },

    async deleteSnippet(_agentId, snippetId) {
      mockSnippets = mockSnippets.filter((item) => item.id !== snippetId)
    },

    async listKnowledgeBases() {
      return mockKnowledgeBases
    },

    async listKnowledgeDocuments() {
      return mockKnowledgeDocs
    },

    async addKnowledgeDocument(_kbId, input) {
      const doc: TideKnowledgeDocument = {
        id: `doc_${Math.random().toString(36).slice(2, 9)}`,
        name: input.name || input.url || 'Document',
        url: input.url,
        folder: input.folder,
        status: 'indexed',
      }
      mockKnowledgeDocs = [doc, ...mockKnowledgeDocs]
      return doc
    },

    async deleteKnowledgeDocument(_kbId, documentId) {
      mockKnowledgeDocs = mockKnowledgeDocs.filter((item) => item.id !== documentId)
    },

    async searchKnowledge(_kbId, query) {
      return [
        {
          id: 'hit_1',
          source: 'api-v1-wire-contract.md',
          score: 0.94,
          text: `Matched "${query}": GET /v1/conversations/{id}/events?since=<seq>&until=settled replays every recorded event deterministically with monotonic sequence IDs.`,
        },
        {
          id: 'hit_2',
          source: 'https://docs.example.com/context-window',
          score: 0.87,
          text: 'GET /v1/conversations/{id}/context returns exact token breakdown across instructions, tools, user turns, and tool results.',
        },
      ]
    },

    async openVoiceRoom(conversationId) {
      return {
        url: 'wss://voice.tidert.local/rtc',
        token: `lk_replay_${conversationId}`,
        room: `voice-${conversationId.slice(-6)}`,
        agent: 'tidert-voice',
        topic: 'tidert.voice.v1',
        expires_in: 900,
      }
    },

    async getWorkspaceDiff() {
      if (mockDiffReviewed) {
        return { files: [], diff: '' }
      }
      const diff = [
        '--- a/src/auth/middleware.ts',
        '+++ b/src/auth/middleware.ts',
        '@@ -14,7 +14,9 @@ export async function verifyBearer(req: Request) {',
        '   const claims = await verifySignature(token)',
        '-  if (!claims.sub) throw new AuthError("missing_subject")',
        '+  if (!claims.sub || claims.gen < await currentTokenGen(claims.sub)) {',
        '+    throw new AuthError("token_revoked")',
        '+  }',
        '   return claims',
        ' }',
      ].join('\n')
      return {
        files: [
          {
            path: 'src/auth/middleware.ts',
            status: 'modified',
            additions: 3,
            deletions: 1,
            diff,
          },
        ],
        diff,
      }
    },

    async reviewWorkspaceFiles(_conversationId, action) {
      if (action === 'approve' || action === 'reject' || action === 'commit') {
        mockDiffReviewed = true
      }
    },

    async listConversations(params) {
      const q = params?.q?.trim().toLowerCase() ?? ''
      const limit = params?.limit && params.limit > 0 ? params.limit : 50
      const offset = params?.cursor ? Number.parseInt(params.cursor, 10) || 0 : 0
      const items = [...sessions.values()]
        .filter((s) => (!params?.agent || s.agent === params.agent))
        .filter((s) => (!q || s.title.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)))
        .sort((a, b) => b.clockMs - a.clockMs)
        .map((s) => ({
          id: s.id,
          agent: s.agent,
          title: s.title,
          status: sessionWireStatus(s),
          updated_at: new Date(s.clockMs).toISOString(),
        }))
      const slice = items.slice(offset, offset + limit)
      const nextCursor = offset + limit < items.length ? String(offset + limit) : null
      return { data: slice, next_cursor: nextCursor }
    },

    async getConversation(conversationId) {
      const session = sessions.get(conversationId)
      if (!session) throw new Error(`Unknown conversation ${conversationId}`)
      return summarizeSession(session)
    },

    async patchConversation(conversationId, patch) {
      const session = sessions.get(conversationId)
      if (!session) throw new Error(`Unknown conversation ${conversationId}`)
      if (patch.title !== undefined) session.title = patch.title
      if (patch.model !== undefined) session.model = patch.model
      if (patch.reasoning_effort !== undefined) session.reasoningEffort = patch.reasoning_effort
      session.clockMs = Date.now()
      return summarizeSession(session)
    },

    async deleteConversation(conversationId) {
      sessions.delete(conversationId)
    },

    async compactConversation(conversationId) {
      const session = sessions.get(conversationId)
      if (!session) return {}
      const nextUsed = Math.max(4_200, Math.round(session.contextWindow.used_tokens * 0.35))
      const max = session.contextWindow.max_tokens ?? 200_000
      session.contextWindow = {
        used_tokens: nextUsed,
        max_tokens: max,
        ratio: nextUsed / max,
        compactions: session.contextWindow.compactions + 1,
        compacting: false,
      }
      return session.contextWindow
    },

    async forkConversation(conversationId, options) {
      const source = sessions.get(conversationId)
      if (!source) throw new Error(`Unknown conversation ${conversationId}`)
      const forkedId = `conv_${Math.random().toString(36).slice(2, 10)}`
      const beforeSeq = options?.before_seq
      const filteredEnvelopes =
        beforeSeq && beforeSeq > 0
          ? source.envelopes.filter((env) => {
              if (env.event.type === 'conversation') return true
              const seqNum = env.sseId
                ? Number.parseInt(env.sseId, 10)
                : env.event.seq
              return !Number.isFinite(seqNum) || seqNum < beforeSeq
            })
          : [...source.envelopes]
      let maxSeq = 0
      for (const env of filteredEnvelopes) {
        if (env.event.type !== 'conversation' && env.event.seq > maxSeq) {
          maxSeq = env.event.seq
        }
      }
      const forked: ReplaySession = {
        ...source,
        id: forkedId,
        title: options?.title?.trim() || `${source.title} (fork)`,
        seq: maxSeq,
        clockMs: Date.now(),
        envelopes: filteredEnvelopes,
        pendingFrames: [],
        pumping: false,
        waitingApproval: false,
        resumeOnDecision: undefined,
        listeners: new Set(),
        cancelled: false,
      }
      sessions.set(forkedId, forked)
      return summarizeSession(forked)
    },

    async exportConversation(conversationId, format = 'markdown') {
      const session = sessions.get(conversationId)
      if (!session) return ''
      const messages = session.envelopes
        .map((env) => env.event)
        .filter((ev): ev is Extract<TideWireEvent, { type: 'message' }> => ev.type === 'message')
      if (format === 'json') {
        return JSON.stringify({ id: session.id, title: session.title, messages }, null, 2)
      }
      const lines = [`# ${session.title}`, '']
      for (const msg of messages) {
        lines.push(`## ${msg.role === 'user' ? 'User' : 'Assistant'}`, '', msg.content, '')
      }
      return lines.join('\n')
    },

    async uploadFile(file): Promise<TideAttachment> {
      const hash = `sha256_${String(file.size)}_${file.name.replaceAll(/\W/g, '')}`
      mockUploadedBlobs.set(hash, file)
      return {
        hash,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        name: file.name,
      }
    },

    async fetchFileBlob(hash) {
      return mockUploadedBlobs.get(hash) ?? new Blob([''], { type: 'application/octet-stream' })
    },

    async createConversation(input) {
      const id = `conv_${Math.random().toString(36).slice(2, 10)}`
      const scenario = inferScenario(input.message ?? '', activeScenario, input.agent)
      const now = Date.now()
      const session: ReplaySession = {
        id,
        agent: input.agent,
        title: input.title ?? (input.message ? input.message.slice(0, 48) : 'New conversation'),
        model: input.model,
        mode: input.mode ?? 'build',
        workdir: input.workdir,
        contextWindow: {
          used_tokens: 18_400,
          max_tokens: 200_000,
          ratio: 18_400 / 200_000,
          compactions: 0,
        },
        scenario,
        seq: 0,
        clockMs: now,
        envelopes: [],
        pendingFrames: [],
        attempts: 1,
        cancelled: false,
      }
      if (input.message) {
        session.pendingFrames = buildInitialFrames(session, input.message)
      }
      sessions.set(id, session)
      if (session.pendingFrames.length > 0) {
        startSessionPump(session)
      }
      return summarizeSession(session)
    },

    async postMessage(conversationId, input) {
      const existing = sessions.get(conversationId)
      if (!existing) {
        throw new Error(`Unknown conversation ${conversationId}`)
      }
      existing.pumpAbort?.abort()
      existing.cancelled = false
      existing.waitingApproval = false
      existing.modeSwitchDecision = undefined
      existing.wakeFrameWait = undefined
      existing.attempts += 1
      if (input.mode) existing.mode = input.mode
      existing.scenario = inferScenario(input.content, activeScenario, existing.agent)
      existing.pendingFrames = buildInitialFrames(existing, input.content)
      startSessionPump(existing)
      return {
        conversation: conversationId,
        status: 'running',
        queued: false,
      }
    },

    async followGlobalEvents({ agent, deltas = false, signal, onEnvelope }) {
      const entry = { agent, deltas, onEnvelope }
      globalListeners.add(entry)
      await new Promise<void>((resolve) => {
        if (signal?.aborted) {
          resolve()
          return
        }
        signal?.addEventListener('abort', () => resolve(), { once: true })
      })
      globalListeners.delete(entry)
    },

    async followEvents({
      conversationId,
      since,
      until = 'settled',
      signal,
      onEnvelope,
    }: TideFollowParams) {
      const session = sessions.get(conversationId)
      if (!session) throw new Error(`Unknown conversation ${conversationId}`)

      for (const stored of session.envelopes) {
        if (signal?.aborted) return
        const seqNum = stored.sseId ? Number.parseInt(stored.sseId, 10) : Number.NaN
        if (Number.isFinite(seqNum) && seqNum <= since) continue
        onEnvelope(stored)
      }

      if (until === 'now') return

      if (!session.pumping && session.pendingFrames.length > 0 && !session.waitingApproval) {
        startSessionPump(session)
      }

      if (
        until === 'settled' &&
        !session.pumping &&
        (session.pendingFrames.length === 0 || session.waitingApproval)
      ) {
        return
      }

      if (!session.listeners) {
        session.listeners = new Set()
      }
      const listeners = session.listeners

      await new Promise<void>((resolve) => {
        if (signal?.aborted) {
          resolve()
          return
        }
        const cleanup = () => {
          listeners.delete(handle)
          signal?.removeEventListener('abort', onAbort)
        }
        const onAbort = () => {
          cleanup()
          resolve()
        }
        const handle = (env: TideSSEEnvelope, isSubagent: boolean) => {
          if (signal?.aborted) {
            cleanup()
            resolve()
            return
          }
          onEnvelope(env)
          const stopsOnSettled =
            env.event.type === 'turn.ended' ||
            (env.event.type === 'approval.requested' && env.event.kind !== 'mode_switch')
          if (until === 'settled' && !isSubagent && stopsOnSettled) {
            cleanup()
            resolve()
          }
        }
        listeners.add(handle)
        signal?.addEventListener('abort', onAbort, { once: true })
      })
    },

    async decideApproval(conversationId, approvalId, input) {
      const session = sessions.get(conversationId)
      if (!session) throw new Error(`Unknown conversation ${conversationId}`)
      if (approvalId === 'appr_mode_plan_to_build') {
        session.modeSwitchDecision =
          'decision' in input && input.decision === 'deny' ? 'denied' : 'approved'
        session.wakeFrameWait?.()
        return
      }
      session.waitingApproval = false
      if (session.resumeOnDecision) {
        const resume = session.resumeOnDecision
        session.resumeOnDecision = undefined
        const nextFrames = resume(input)
        session.pendingFrames.push(...nextFrames)
        startSessionPump(session)
      }
    },

    async cancel(conversationId) {
      const session = sessions.get(conversationId)
      if (!session) return
      session.cancelled = true
      session.waitingApproval = false
      session.pendingFrames = []
      session.pumpAbort?.abort()
      const env = nextEnvelope(session, {
        delayMs: 10,
        build: (seq, isoAt) => ({
          type: 'turn.ended',
          seq: seq(),
          at: isoAt(),
          status: 'interrupted',
        }),
      })
      broadcastSessionEnvelope(session, env, false)
      return summarizeSession(session)
    },

    async getContext(conversationId) {
      const session = sessions.get(conversationId)
      const used = session?.contextWindow.used_tokens ?? 18_400
      const windowTokens = session?.contextWindow.max_tokens ?? 200_000
      const limitTokens = Math.max(4_096, windowTokens - 4_096)
      const instructions = Math.min(4_200, Math.round(used * 0.22))
      const tools = Math.min(5_400, Math.round(used * 0.28))
      const remaining = Math.max(0, used - instructions - tools)
      const user = Math.round(remaining * 0.14)
      const assistant = Math.round(remaining * 0.24)
      const toolCalls = Math.round(remaining * 0.16)
      const framing = Math.round(remaining * 0.04)
      const toolResults = Math.max(0, remaining - user - assistant - toolCalls - framing)
      return {
        id: conversationId,
        tokens: used,
        window: windowTokens,
        limit: limitTokens,
        available: Math.max(0, limitTokens - used),
        pressure: used / limitTokens,
        compact_at: Math.round(limitTokens * 0.9),
        window_known: true,
        compactions: session?.contextWindow.compactions ?? 0,
        breakdown: {
          total: used,
          instructions,
          tools,
          summary: 0,
          recalls: 0,
          user,
          last_user: Math.min(user, 180),
          assistant,
          tool_calls: toolCalls,
          tool_results: toolResults,
          media: 0,
          framing,
          framing_measured: true,
          exact: true,
          tool_list: [
            { name: 'filesystem.edit', tokens: Math.round(tools * 0.32) },
            { name: 'bash', tokens: Math.round(tools * 0.28) },
            { name: 'filesystem.read', tokens: Math.round(tools * 0.22) },
            { name: 'filesystem.grep', tokens: Math.max(0, tools - Math.round(tools * 0.82)) },
          ],
        },
      }
    },
  }
}
