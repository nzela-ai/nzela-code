'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { useTideState } from '@/components/tidert/tide-provider'
import { TaskList } from '@/components/ui/task-list'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { selectTideTasks } from '@/lib/tidert/reducer'

/**
 * `TaskList` pre-wired onto TideRT `plan.updated` (`goal` and `todos`),
 * background tasks, sub-agent runs, and optional `tool.call` spans.
 */
export function TideTaskList({
  store,
  title,
  doneLabel,
  includeTodos = true,
  includeBackgroundTasks = true,
  includeSubagents = true,
  todosOnly = false,
  backgroundOnly = false,
  includeToolCalls = false,
  defaultOpen = true,
  variant = 'default',
  hideWhenEmpty = true,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  title?: string
  doneLabel?: string
  includeTodos?: boolean
  includeBackgroundTasks?: boolean
  includeSubagents?: boolean
  todosOnly?: boolean
  backgroundOnly?: boolean
  includeToolCalls?: boolean
  defaultOpen?: boolean
  variant?: 'default' | 'docked'
  hideWhenEmpty?: boolean
  locale?: string
  className?: string
}) {
  const state = useTideState(store)
  const tasks = selectTideTasks(state, {
    includeTodos,
    includeBackgroundTasks,
    includeSubagents,
    includeToolCalls,
    todosOnly,
    backgroundOnly,
  })
  const isFr = locale?.startsWith('fr') ?? false
  const usesTodoGoal = !backgroundOnly && (todosOnly || includeTodos)
  const resolvedTitle =
    title ??
    (usesTodoGoal ? state.goal : undefined) ??
    (backgroundOnly || !includeTodos
      ? isFr
        ? 'Tâches de fond'
        : 'Background tasks'
      : isFr
        ? 'Tâches'
        : 'Tasks')
  const resolvedDoneLabel =
    doneLabel ??
    (backgroundOnly || !includeTodos
      ? isFr
        ? 'Tâches de fond terminées'
        : 'All background tasks complete'
      : isFr
        ? 'Toutes les tâches sont terminées'
        : 'All tasks complete')

  if (hideWhenEmpty && tasks.length === 0) return null

  return (
    <TaskList
      tasks={tasks}
      title={resolvedTitle}
      doneLabel={resolvedDoneLabel}
      defaultOpen={defaultOpen}
      variant={variant}
      className={className}
    />
  )
}

/**
 * Compact docked task bar designed to sit directly above `<TideComposer />`.
 * Appears ONLY during an active turn once the agent launches a todo list (`plan.updated`),
 * highlights the current task with `<TaskList />`'s spinner, text-swap, shimmer, and
 * `done/total` counter, and automatically fades away when the turn finishes (or immediately
 * when stopped, errored, or viewing already-settled historical sessions).
 */
export function TideComposerTaskBar({
  store,
  defaultOpen = false,
  autoHideOnTurnEnd = true,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  defaultOpen?: boolean
  autoHideOnTurnEnd?: boolean
  locale?: string
  className?: string
}) {
  const state = useTideState(store)
  const reduce = useReducedMotion()
  const tasks = selectTideTasks(state, { todosOnly: true })
  const isFr = locale?.startsWith('fr') ?? false
  const resolvedTitle = state.goal ?? (isFr ? 'Tâches' : 'Tasks')
  const resolvedDoneLabel = isFr
    ? 'Toutes les tâches sont terminées'
    : 'All tasks complete'

  const turnKey = `${state.conversationId ?? 'draft'}:${String(state.turnCount)}`
  const [dismissedTurnKey, setDismissedTurnKey] = useState<string | null>(null)
  const allDone = tasks.length > 0 && tasks.every((task) => task.state === 'done')
  const turnSettledWithTodos =
    autoHideOnTurnEnd &&
    state.status === 'idle' &&
    state.activeTurnHasTodos &&
    tasks.length > 0

  useEffect(() => {
    if (!turnSettledWithTodos) return
    const holdMs = allDone ? 950 : 120
    const timer = window.setTimeout(() => {
      setDismissedTurnKey(turnKey)
    }, holdMs)
    return () => window.clearTimeout(timer)
  }, [allDone, turnKey, turnSettledWithTodos])

  const shouldShow = autoHideOnTurnEnd
    ? state.activeTurnHasTodos && tasks.length > 0 && dismissedTurnKey !== turnKey
    : tasks.length > 0

  const batchKey = `${turnKey}:${tasks[0]?.id ?? 'empty'}`

  return (
    <AnimatePresence initial={false}>
      {shouldShow ? (
        <motion.div
          key="composer-task-bar"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6, filter: 'blur(3px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 4, filter: 'blur(2px)' }}
          transition={
            reduce
              ? { duration: 0.1 }
              : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
          }
          className="w-full"
        >
          <TaskList
            key={batchKey}
            tasks={tasks}
            title={resolvedTitle}
            doneLabel={resolvedDoneLabel}
            defaultOpen={defaultOpen}
            variant="docked"
            className={className}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
