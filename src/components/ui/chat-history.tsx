'use client'

import * as React from 'react'
import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import { Button } from '@/components/ui/button'
import { ConversationBubble, ConversationContent } from '@/components/ui/conversation'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { ArrowDown, Check, Copy, GitFork, History, Pencil, X } from "lucide-react"

type ChatHistoryEditLabels = {
  edit?: string
  copy?: string
  copied?: string
  cancel?: string
  submit?: string
  branchHint?: string
}

type ChatHistoryMessage = {
  id: string
  from: 'user' | 'agent'
  content: React.ReactNode
  attachments?: React.ReactNode
  rawText?: string
  onEdit?: (nextText: string) => void | Promise<void>
  editLabels?: ChatHistoryEditLabels
}

type Phase = 'closed' | 'open' | 'closing'

const HistoryContext = React.createContext<{
  open: boolean
  toggle: () => void
  listId: string
  trigger: React.RefObject<HTMLButtonElement | null>
} | null>(null)

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'
const OPEN_MS = 340
const CLOSE_MS = 260
const FADE_MS = 150

const STAGGER_MS = 25
const STAGGERED = 5

const REACH = 200
const SOFT = 4

const PICK_DELAY_MS = 120
const PICK_INSET = 32
const DEFAULT_ANCHOR_RATIO = 0.32
const MIN_ANCHOR_OFFSET = 120
const MAX_ANCHOR_OFFSET = 260
const BOTTOM_THRESHOLD = 64

function computePromptAnchorOffset(
  stageHeight: number,
  bottomInset: number,
  ratio: number,
): number {
  const usable = Math.max(0, stageHeight - bottomInset)
  if (usable <= 0) return 48
  return Math.round(
    Math.min(MAX_ANCHOR_OFFSET, Math.max(MIN_ANCHOR_OFFSET, usable * ratio), usable * 0.45),
  )
}

const GLIDE_EASE = 'cubic-bezier(0.65, 0, 0.35, 1)'
const glideFor = (distance: number) => Math.min(800, 400 + distance * 0.25)
const BLINK_MS = 420

const PILL = 'group-data-[align=end]/bubble:rounded-ee-[18px]'

function ChatHistoryUserEntry({ message }: { message: ChatHistoryMessage }) {
  const textValue =
    message.rawText ?? (typeof message.content === 'string' ? message.content : '')
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState(textValue)
  const [submitting, setSubmitting] = React.useState(false)
  const [copied, setCopied] = React.useState(false)

  const handleCopy = () => {
    if (!textValue || typeof navigator === 'undefined' || !navigator.clipboard) return
    void navigator.clipboard.writeText(textValue).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }

  const handleSubmitEdit = async () => {
    const trimmed = draft.trim()
    if (!trimmed || !message.onEdit || submitting) return
    setSubmitting(true)
    try {
      await message.onEdit(trimmed)
      setEditing(false)
    } finally {
      setSubmitting(false)
    }
  }

  if (editing && message.onEdit) {
    return (
      <div
        data-history-id={message.id}
        data-slot="user-message-editor"
        className="flex w-full flex-col items-end gap-1.5 group-data-[history=closing]/history:motion-safe:invisible group-data-[history=open]/history:motion-safe:invisible"
      >
        <div className="flex w-full max-w-xl flex-col gap-2 rounded-2xl border border-border bg-card p-2.5 shadow-xs">
          <Textarea
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                setEditing(false)
              } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void handleSubmitEdit()
              }
            }}
            className="min-h-20"
            aria-label={message.editLabels?.edit ?? 'Edit message'}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <GitFork className="size-3" aria-hidden />
              <span>
                {message.editLabels?.branchHint ?? 'Branches conversation from this point'}
              </span>
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="xs"
                disabled={submitting}
                onClick={() => setEditing(false)}
              >
                <span>{message.editLabels?.cancel ?? 'Cancel'}</span>
              </Button>
              <Button
                size="xs"
                loading={submitting}
                disabled={!draft.trim()}
                onClick={() => void handleSubmitEdit()}
              >
                <span>{message.editLabels?.submit ?? 'Send'}</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="group/user-msg flex flex-col items-end gap-1 group-data-[history=closing]/history:motion-safe:invisible group-data-[history=open]/history:motion-safe:invisible">
      {message.attachments ? (
        <div data-slot="chat-history-attachments" className="max-w-[85%]">
          {message.attachments}
        </div>
      ) : null}
      <div className="flex max-w-full items-center gap-1">
        {textValue || message.onEdit ? (
          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within/user-msg:opacity-100 group-hover/user-msg:opacity-100">
            {textValue ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={
                  copied
                    ? (message.editLabels?.copied ?? 'Copied')
                    : (message.editLabels?.copy ?? 'Copy message')
                }
                title={
                  copied
                    ? (message.editLabels?.copied ?? 'Copied')
                    : (message.editLabels?.copy ?? 'Copy message')
                }
                onClick={handleCopy}
              >
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              </Button>
            ) : null}
            {message.onEdit ? (
              <Button
                variant="ghost"
                size="icon-xs"
                data-slot="user-message-edit-trigger"
                aria-label={message.editLabels?.edit ?? 'Edit and resend'}
                title={message.editLabels?.edit ?? 'Edit and resend'}
                onClick={() => {
                  setDraft(textValue)
                  setEditing(true)
                }}
              >
                <Pencil aria-hidden />
              </Button>
            ) : null}
          </div>
        ) : null}
        <ConversationBubble
          data-history-id={message.id}
          align="end"
          variant="secondary"
        >
          <ConversationContent className={PILL}>{message.content}</ConversationContent>
        </ConversationBubble>
      </div>
    </div>
  )
}

type Pose = { x: number; y: number; opacity: number; blur: number }

const REST: Pose = { x: 0, y: 0, opacity: 1, blur: 0 }

const keyframe = ({ x, y, opacity, blur }: Pose) => ({
  transform: `translate(${String(x)}px, ${String(y)}px)`,
  opacity,
  filter: `blur(${String(blur)}px)`,
})

function poseOver(origin: DOMRect, edge: DOMRect, home: DOMRect, scale: number): Pose {
  const x = (origin.left - home.left) / scale
  const y = (origin.top - home.top) / scale
  if (origin.bottom > edge.top && origin.top < edge.bottom) return { x, y, opacity: 1, blur: 0 }
  return { x: 0, y: Math.sign(y) * REACH, opacity: 0, blur: SOFT }
}

const findIn = (root: HTMLElement, id: string) =>
  root.querySelector<HTMLElement>(`[data-history-id="${CSS.escape(id)}"]`)

function revealFor(stage: HTMLElement, message: HTMLElement, floor: number) {
  const edge = stage.getBoundingClientRect()
  const box = message.getBoundingClientRect()
  if (box.top >= edge.top + PICK_INSET && box.bottom <= floor) return null
  const scale = edge.height / stage.offsetHeight || 1
  const from = stage.scrollTop
  stage.scrollTop = from + (box.top - edge.top) / scale - PICK_INSET
  const to = stage.scrollTop
  stage.scrollTop = from
  return to
}

function blinkFrames(content: HTMLElement): Keyframe[] {
  const style = getComputedStyle(content)
  const base = style.backgroundColor
  return [
    { backgroundColor: base, easing: 'ease-out' },
    { backgroundColor: `color-mix(in oklch, ${base} 78%, ${style.color})`, offset: 0.35, easing: 'ease-in-out' },
    { backgroundColor: base },
  ]
}

function ChatHistory({
  messages,
  anchorOffsetRatio = DEFAULT_ANCHOR_RATIO,
  following = false,
  className,
  children,
  onKeyDown,
  ...props
}: React.ComponentProps<'div'> & {
  messages: ChatHistoryMessage[]
  anchorOffsetRatio?: number
  following?: boolean
}) {
  const [phase, setPhase] = React.useState<Phase>('closed')
  const [canScrollDown, setCanScrollDown] = React.useState(false)
  const transcript = React.useRef<HTMLDivElement>(null)
  const messagesBox = React.useRef<HTMLDivElement>(null)
  const spacer = React.useRef<HTMLDivElement>(null)
  const column = React.useRef<HTMLDivElement>(null)
  const trigger = React.useRef<HTMLButtonElement>(null)
  const composer = React.useRef<HTMLDivElement>(null)
  const flights = React.useRef(new Map<string, Animation>())
  const scrollGlide = React.useRef<{ cancel: () => void } | null>(null)
  const anchoredPrompt = React.useRef<string | null>(null)
  const autoFollow = React.useRef(true)
  const followingRef = React.useRef(following)
  const lastFollowingEndMs = React.useRef(0)
  const lastScrollTop = React.useRef(0)
  const track = React.useRef<{
    initialized: boolean
    firstId: string | null
    lastPromptId: string | null
    promptCount: number
  }>({
    initialized: false,
    firstId: null,
    lastPromptId: null,
    promptCount: 0,
  })
  const fresh = React.useRef(false)
  const picked = React.useRef<string | null>(null)
  const ticket = React.useRef(0)
  const listId = React.useId()
  const prompts = messages.filter((message) => message.from === 'user')
  const promptCount = prompts.length
  const firstMessageId = messages[0]?.id ?? null
  const lastPromptId = prompts.at(-1)?.id ?? null

  const fly = React.useCallback((open: boolean, fromTranscript: boolean) => {
    const stage = transcript.current
    const list = column.current
    if (!stage || !list) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const edge = stage.getBoundingClientRect()
    const run = ++ticket.current
    list.dataset.flying = ''
    const copies = [...list.querySelectorAll<HTMLElement>('[data-history-id]')]
    const landed = copies.map((copy, index) => {
      const id = copy.dataset.historyId ?? ''
      const drawn = copy.getBoundingClientRect()
      const style = getComputedStyle(copy)
      const opacity = Number(style.opacity)
      const blur = Number(/blur\(([\d.]+)px\)/.exec(style.filter)?.[1] ?? 0)
      flights.current.get(id)?.cancel()
      const home = copy.getBoundingClientRect()

      const scale = home.width / copy.offsetWidth || 1
      const origin = findIn(stage, id)?.getBoundingClientRect()
      const away: Pose =
        still || !origin ? { ...REST, opacity: 0 } : poseOver(origin, edge, home, scale)
      const now: Pose = fromTranscript
        ? away
        : {
            x: (drawn.left - home.left) / scale,
            y: (drawn.top - home.top) / scale,
            opacity,
            blur,
          }
      const flight = copy.animate([keyframe(now), keyframe(open ? REST : away)], {
        duration: still ? FADE_MS : open ? OPEN_MS : CLOSE_MS,
        delay:
          open && fromTranscript && !still
            ? Math.min(copies.length - 1 - index, STAGGERED) * STAGGER_MS
            : 0,
        easing: still ? 'ease-out' : EASE,
        fill: 'both',
      })
      flights.current.set(id, flight)
      return flight.finished
    })
    Promise.all(landed).then(
      () => {
        if (ticket.current !== run) return
        delete list.dataset.flying
        if (!open) {
          setPhase('closed')
          return
        }
        for (const flight of flights.current.values()) flight.cancel()
        flights.current.clear()
      },
      () => {},
    )
  }, [])

  const floating = Boolean(children)

  React.useLayoutEffect(() => {
    if (!following && followingRef.current) {
      lastFollowingEndMs.current = performance.now()
    }
    followingRef.current = following
  }, [following])

  const syncScrollButton = React.useCallback(() => {
    const stage = transcript.current
    if (!stage) return
    lastScrollTop.current = stage.scrollTop
    const remaining = stage.scrollHeight - stage.scrollTop - stage.clientHeight
    const next = remaining > BOTTOM_THRESHOLD
    setCanScrollDown((prev) => (prev === next ? prev : next))
  }, [])

  const handleTranscriptScroll = React.useCallback(() => {
    const stage = transcript.current
    if (!stage) return
    const currentTop = stage.scrollTop
    const remaining = stage.scrollHeight - currentTop - stage.clientHeight
    if (!scrollGlide.current) {
      if (currentTop < lastScrollTop.current - 6 && remaining > BOTTOM_THRESHOLD) {
        autoFollow.current = false
      } else if (remaining <= BOTTOM_THRESHOLD) {
        autoFollow.current = true
      }
    }
    lastScrollTop.current = currentTop
    const next = remaining > BOTTOM_THRESHOLD
    setCanScrollDown((prev) => (prev === next ? prev : next))
  }, [])

  const syncTurnSpacer = React.useCallback(() => {
    const stage = transcript.current
    const box = messagesBox.current
    const pad = spacer.current
    if (!stage || !box || !pad) return

    const anchorId = anchoredPrompt.current
    if (!anchorId || track.current.promptCount <= 1) {
      if (pad.style.height !== '0px') pad.style.height = '0px'
      return
    }

    const anchorNode = findIn(stage, anchorId)
    const lastNode = box.lastElementChild as HTMLElement | null
    if (!anchorNode || !lastNode) {
      if (pad.style.height !== '0px') pad.style.height = '0px'
      return
    }

    const composerHeight = floating ? (composer.current?.offsetHeight ?? 80) : 0
    const bottomInset = floating ? composerHeight + 24 : 20
    const anchorTopInset = computePromptAnchorOffset(
      stage.clientHeight,
      bottomInset,
      anchorOffsetRatio,
    )
    const occupied = Math.max(
      0,
      lastNode.getBoundingClientRect().bottom - anchorNode.getBoundingClientRect().top,
    )
    const desiredStage = Math.max(0, stage.clientHeight - anchorTopInset - bottomInset)
    const needed = Math.max(0, Math.ceil(desiredStage - occupied))
    const heightPx = `${String(needed)}px`
    if (pad.style.height !== heightPx) {
      pad.style.height = heightPx
    }
  }, [anchorOffsetRatio, floating])

  const keepLatestAboveComposer = React.useCallback(() => {
    if (!autoFollow.current || scrollGlide.current) return
    const activeFollow =
      followingRef.current || performance.now() - lastFollowingEndMs.current < 320
    if (!activeFollow) return
    const stage = transcript.current
    const box = messagesBox.current
    if (!stage || !box || box.childElementCount === 0) return
    const stageRect = stage.getBoundingClientRect()
    const boxRect = box.getBoundingClientRect()
    const floor =
      floating && composer.current
        ? composer.current.getBoundingClientRect().top - 16
        : stageRect.bottom - 20
    const overflow = boxRect.bottom - floor
    if (overflow > 1) {
      const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight)
      const nextTop = Math.min(maxScroll, stage.scrollTop + Math.ceil(overflow))
      if (nextTop > stage.scrollTop) {
        stage.scrollTop = nextTop
        lastScrollTop.current = nextTop
      }
    }
  }, [floating])

  const glideStageTo = React.useCallback((targetTop: number) => {
    const stage = transcript.current
    if (!stage) return
    scrollGlide.current?.cancel()

    const clamped = Math.max(0, Math.min(stage.scrollHeight - stage.clientHeight, targetTop))
    const from = stage.scrollTop
    if (
      Math.abs(clamped - from) < 2 ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      stage.scrollTop = clamped
      return
    }

    let frame = 0
    const takeBack = ['wheel', 'touchstart', 'pointerdown'] as const
    const anim = stage.animate([], {
      duration: Math.min(480, 280 + Math.abs(clamped - from) * 0.2),
      easing: EASE,
      fill: 'forwards',
    })
    const cancel = () => {
      cancelAnimationFrame(frame)
      anim.cancel()
      for (const type of takeBack) stage.removeEventListener(type, cancel)
      if (scrollGlide.current?.cancel === cancel) scrollGlide.current = null
    }
    scrollGlide.current = { cancel }

    frame = requestAnimationFrame(function step() {
      if (anim.playState === 'idle') return
      const progress = anim.effect?.getComputedTiming().progress ?? 1
      stage.scrollTop = from + (clamped - from) * progress
      if (anim.playState === 'running') frame = requestAnimationFrame(step)
    })
    anim.finished.then(
      () => {
        stage.scrollTop = clamped
        lastScrollTop.current = clamped
        cancel()
        keepLatestAboveComposer()
        syncScrollButton()
      },
      () => {},
    )
    for (const type of takeBack) {
      stage.addEventListener(type, cancel, { passive: true, once: true })
    }
  }, [keepLatestAboveComposer, syncScrollButton])

  React.useLayoutEffect(() => {
    const node = composer.current
    const host = node?.parentElement
    if (!node || !host) return
    const measure = () => {
      syncTurnSpacer()
      host.style.setProperty('--history-composer', `${String(node.offsetHeight)}px`)
      keepLatestAboveComposer()
      syncScrollButton()
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(node)
    return () => watch.disconnect()
  }, [floating, keepLatestAboveComposer, syncScrollButton, syncTurnSpacer])

  React.useLayoutEffect(() => {
    const stage = transcript.current
    const box = messagesBox.current
    if (!stage || !box) return
    const onResize = () => {
      syncTurnSpacer()
      keepLatestAboveComposer()
      syncScrollButton()
    }
    const watch = new ResizeObserver(onResize)
    watch.observe(stage)
    watch.observe(box)
    return () => watch.disconnect()
  }, [keepLatestAboveComposer, syncScrollButton, syncTurnSpacer])

  React.useEffect(
    () => () => {
      scrollGlide.current?.cancel()
    },
    [],
  )

  React.useLayoutEffect(() => {
    const stage = transcript.current
    const prev = track.current

    if (!stage) {
      track.current = {
        initialized: true,
        firstId: firstMessageId,
        lastPromptId,
        promptCount,
      }
      return
    }

    if (messages.length === 0) {
      scrollGlide.current?.cancel()
      anchoredPrompt.current = null
      autoFollow.current = true
      track.current = {
        initialized: true,
        firstId: null,
        lastPromptId: null,
        promptCount: 0,
      }
      syncTurnSpacer()
      stage.scrollTop = 0
      syncScrollButton()
      return
    }

    const isFreshOptimisticFirstTurn =
      messages.length === 1 && Boolean(firstMessageId?.startsWith('optimistic-user-'))
    const switchedConversation =
      (!prev.initialized && !isFreshOptimisticFirstTurn) ||
      (prev.firstId !== null &&
        firstMessageId !== null &&
        prev.firstId !== firstMessageId &&
        !prev.firstId.startsWith('optimistic-user-'))

    if (switchedConversation) {
      scrollGlide.current?.cancel()
      anchoredPrompt.current = null
      autoFollow.current = true
      track.current = {
        initialized: true,
        firstId: firstMessageId,
        lastPromptId,
        promptCount,
      }
      syncTurnSpacer()
      if (promptCount <= 1 || !lastPromptId) {
        stage.scrollTop = 0
      } else {
        const anchorNode = findIn(stage, lastPromptId)
        if (anchorNode) {
          const composerHeight = floating ? (composer.current?.offsetHeight ?? 80) : 0
          const bottomInset = floating ? composerHeight + 24 : 20
          const anchorTopInset = computePromptAnchorOffset(
            stage.clientHeight,
            bottomInset,
            anchorOffsetRatio,
          )
          const edge = stage.getBoundingClientRect()
          const box = anchorNode.getBoundingClientRect()
          const desired = stage.scrollTop + (box.top - edge.top) - anchorTopInset
          stage.scrollTop = Math.max(
            0,
            Math.min(stage.scrollHeight - stage.clientHeight, desired),
          )
        } else {
          stage.scrollTop = stage.scrollHeight
        }
      }
      syncScrollButton()
      return
    }

    if (
      promptCount === prev.promptCount &&
      prev.lastPromptId?.startsWith('optimistic-user-') &&
      lastPromptId &&
      lastPromptId !== prev.lastPromptId
    ) {
      if (anchoredPrompt.current === prev.lastPromptId) {
        anchoredPrompt.current = lastPromptId
      }
      track.current = {
        initialized: true,
        firstId: firstMessageId,
        lastPromptId,
        promptCount,
      }
      syncTurnSpacer()
      syncScrollButton()
      return
    }

    if (promptCount > prev.promptCount && lastPromptId) {
      autoFollow.current = true
      anchoredPrompt.current = promptCount >= 2 ? lastPromptId : null
      track.current = {
        initialized: true,
        firstId: firstMessageId,
        lastPromptId,
        promptCount,
      }
      syncTurnSpacer()
      if (promptCount === 1) {
        scrollGlide.current?.cancel()
        stage.scrollTop = 0
      } else {
        const anchorNode = findIn(stage, lastPromptId)
        if (anchorNode) {
          const composerHeight = floating ? (composer.current?.offsetHeight ?? 80) : 0
          const bottomInset = floating ? composerHeight + 24 : 20
          const anchorTopInset = computePromptAnchorOffset(
            stage.clientHeight,
            bottomInset,
            anchorOffsetRatio,
          )
          const edge = stage.getBoundingClientRect()
          const box = anchorNode.getBoundingClientRect()
          const targetTop = stage.scrollTop + (box.top - edge.top) - anchorTopInset
          glideStageTo(targetTop)
        }
      }
      syncScrollButton()
      return
    }

    track.current = {
      initialized: true,
      firstId: firstMessageId,
      lastPromptId,
      promptCount,
    }
    syncTurnSpacer()
    keepLatestAboveComposer()
    syncScrollButton()
  }, [
    anchorOffsetRatio,
    firstMessageId,
    floating,
    glideStageTo,
    keepLatestAboveComposer,
    lastPromptId,
    messages,
    promptCount,
    syncScrollButton,
    syncTurnSpacer,
  ])

  React.useLayoutEffect(() => {
    if (phase !== 'open') return
    if (fresh.current) {
      fresh.current = false
      fly(true, true)
    }
    const buttons = column.current?.querySelectorAll('button')
    buttons?.[buttons.length - 1]?.focus({ preventScroll: true })
  }, [phase, fly])

  const show = () => {
    if (phase === 'open') return
    picked.current = null
    if (phase === 'closing') fly(true, false)
    else fresh.current = true
    setPhase('open')
  }

  const hide = () => {
    if (phase !== 'open') return

    if (column.current?.contains(document.activeElement)) trigger.current?.focus({ preventScroll: true })
    fly(false, false)
    setPhase('closing')
  }

  const pick = (id: string) => {
    picked.current = id
    hide()
  }

  React.useEffect(() => {
    const stage = transcript.current
    const id = picked.current
    if (phase !== 'closed' || !stage || !id) return
    picked.current = null
    const message = findIn(stage, id)
    const content = message?.querySelector<HTMLElement>('[data-slot=conversation-content]')
    if (!message || !content) return
    let clock: Animation | undefined
    let blink: Animation | undefined
    let frame = 0
    const flash = () => {
      blink = content.animate(blinkFrames(content), { duration: BLINK_MS, iterations: 2 })
    }
    const takeBack = ['wheel', 'touchstart', 'pointerdown'] as const
    const stop = () => clock?.cancel()
    const wait = setTimeout(() => {
      const floor = composer.current?.getBoundingClientRect().top ?? stage.getBoundingClientRect().bottom
      const to = revealFor(stage, message, floor)
      if (to === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        if (to !== null) stage.scrollTop = to
        flash()
        return
      }
      const from = stage.scrollTop
      const glide = stage.animate([], {
        duration: glideFor(Math.abs(to - from)),
        easing: GLIDE_EASE,
        fill: 'forwards',
      })
      clock = glide
      frame = requestAnimationFrame(function step() {

        if (glide.playState === 'idle') return
        stage.scrollTop = from + (to - from) * (glide.effect?.getComputedTiming().progress ?? 1)
        if (glide.playState === 'running') frame = requestAnimationFrame(step)
      })
      glide.finished.then(() => {
        stage.scrollTop = to
        flash()
      }, () => {})
      for (const type of takeBack) stage.addEventListener(type, stop, { passive: true, once: true })
    }, PICK_DELAY_MS)
    return () => {
      clearTimeout(wait)
      cancelAnimationFrame(frame)
      clock?.cancel()
      blink?.cancel()
      for (const type of takeBack) stage.removeEventListener(type, stop)
    }
  }, [phase])

  return (
    <HistoryContext
      value={{ open: phase === 'open', toggle: phase === 'open' ? hide : show, listId, trigger }}
    >
      <div
        data-slot="chat-history"
        data-history={phase}
        data-floating={floating ? '' : undefined}
        className={cn('group/history relative isolate min-h-0', className)}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.key !== 'Escape' || phase !== 'open' || event.defaultPrevented) return
          event.preventDefault()
          hide()
        }}
        {...props}
      >

        <div
          ref={transcript}
          data-slot="chat-history-transcript"
          inert={phase !== 'closed'}
          onScroll={handleTranscriptScroll}
          onWheel={(event) => {
            if (event.deltaY < -2) {
              autoFollow.current = false
            }
          }}
          className="absolute inset-0 flex flex-col overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1rem)] [scrollbar-gutter:stable_both-edges] transition-opacity duration-300 ease-out group-data-[history=closing]/history:duration-250 group-data-[history=open]/history:opacity-50"
        >

          <div className="mx-auto flex w-full max-w-3xl flex-col px-4 pt-7 pb-5 sm:pt-8 group-data-floating/history:pb-[calc(var(--history-composer,5rem)+1.5rem)]">
            <div ref={messagesBox} className="flex flex-col gap-6">
              {messages.map((message) =>
                message.from === 'user' ? (
                  <ChatHistoryUserEntry key={message.id} message={message} />
                ) : (
                  <div
                    key={message.id}
                    data-slot="chat-history-reply"

                    className="flex flex-col gap-3 text-sm leading-6 [unicode-bidi:plaintext] **:[unicode-bidi:plaintext]"
                  >
                    {message.content}
                  </div>
                ),
              )}
            </div>
            <div
              ref={spacer}
              aria-hidden
              data-slot="chat-history-spacer"
              className="w-full shrink-0"
            />
          </div>
        </div>

        <div
          aria-hidden
          data-slot="chat-history-backdrop"
          className="pointer-events-none invisible absolute inset-0 opacity-0 backdrop-blur-sm transition-opacity duration-300 ease-out group-data-[history=closing]/history:visible group-data-[history=closing]/history:duration-250 group-data-[history=open]/history:visible group-data-[history=open]/history:opacity-100"
        />
        {phase === 'closed' ? null : (
          <div
            ref={column}
            data-slot="chat-history-column"
            inert={phase === 'closing'}
            onClick={(event) => {
              if (!(event.target as Element).closest('button')) hide()
            }}

            className="absolute inset-0 flex flex-col-reverse overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1rem)] [scrollbar-gutter:stable_both-edges] data-flying:overflow-hidden"
          >
            <ol
              id={listId}
              aria-label="Your messages"
              className="mx-auto flex w-full max-w-3xl flex-col gap-2 p-4 group-data-floating/history:pb-[calc(var(--history-composer,4rem)+2rem)]"
              onKeyDown={(event) => {
                const buttons = [...event.currentTarget.querySelectorAll('button')]
                const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
                const next = {
                  ArrowUp: at - 1,
                  ArrowDown: at + 1,
                  Home: 0,
                  End: buttons.length - 1,
                }[event.key]
                if (next === undefined) return
                event.preventDefault()
                buttons[Math.max(0, Math.min(buttons.length - 1, next))]?.focus()
              }}
            >
              {prompts.map((message) => (
                <li key={message.id} className="flex flex-col">
                  <ConversationBubble
                    data-history-id={message.id}
                    align="end"
                    variant="secondary"
                    className="transition-[scale] duration-150 ease-out active:scale-96 motion-reduce:active:scale-100"
                  >
                    <ConversationContent
                      render={<button type="button" onClick={() => pick(message.id)} />}
                      className={cn(PILL, 'cursor-pointer')}
                    >
                      {message.content}
                    </ConversationContent>
                  </ConversationBubble>
                </li>
              ))}
            </ol>
          </div>
        )}

        {phase === 'closed' && canScrollDown ? (
          <div
            style={{ bottom: 'calc(var(--history-composer, 5rem) + 0.5rem)' }}
            className="pointer-events-none absolute inset-x-0 z-10 flex justify-center"
          >
            <button
              type="button"
              data-slot="chat-history-scroll-bottom"
              aria-label="Scroll to latest output"
              onClick={() => {
                const stage = transcript.current
                if (!stage) return
                autoFollow.current = true
                glideStageTo(stage.scrollHeight - stage.clientHeight)
              }}
              className="pointer-events-auto inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-background/85 text-muted-foreground shadow-md backdrop-blur-md transition-[color,background-color,transform] duration-150 outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-95"
            >
              <ArrowDown className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}

        {floating ? (
          <div
            ref={composer}
            data-slot="chat-history-composer"
            className="pointer-events-none absolute inset-x-0 bottom-0 *:pointer-events-auto"
          >
            {children}
          </div>
        ) : null}
      </div>
    </HistoryContext>
  )
}

const SWAP =
  'transition-[opacity,scale,filter] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-[opacity]'

const TRIGGER =
  'group/history-trigger relative inline-flex size-7 shrink-0 items-center justify-center rounded-[min(var(--radius-md),12px)] text-muted-foreground transition-[color,background-color,box-shadow,scale] duration-150 ease-out outline-none select-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-96 aria-expanded:text-foreground motion-reduce:active:scale-100 [&_svg]:size-4'

function ChatHistoryTrigger({
  render,
  className,
  ref,
  ...props
}: useRender.ComponentProps<'button'>) {
  const history = React.use(HistoryContext)
  if (!history) throw new Error('ChatHistoryTrigger must be used within ChatHistory')
  return useRender({
    defaultTagName: 'button',
    render,
    ref: ref ? [history.trigger, ref] : history.trigger,
    props: mergeProps<'button'>(
      {
        type: 'button',
        'aria-label': 'Your messages',
        'aria-expanded': history.open,
        'aria-controls': history.open ? history.listId : undefined,
        onClick: history.toggle,
        className: cn(TRIGGER, className),
        children: (
          <>
            <History aria-hidden className={cn(
                                SWAP,
                                'group-aria-expanded/history-trigger:scale-25 group-aria-expanded/history-trigger:opacity-0 group-aria-expanded/history-trigger:blur-xs',
                              )} />
            <X aria-hidden className={cn(
                                SWAP,
                                'absolute scale-25 opacity-0 blur-xs group-aria-expanded/history-trigger:scale-100 group-aria-expanded/history-trigger:opacity-100 group-aria-expanded/history-trigger:blur-none',
                              )} />
          </>
        ),
      },
      props,

      { 'data-slot': 'chat-history-trigger' } as React.ComponentProps<'button'>,
    ),
  })
}

function ChatHistoryComposer({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="chat-history-composer-seat"
      className="bg-linear-to-t from-background via-background/95 via-65% to-transparent pt-6"
    >
      <div
        className={cn(
          'relative mx-auto w-full max-w-3xl px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-4',
          '**:data-[slot=chat-input]:bg-muted/80 **:data-[slot=chat-input]:shadow-lg **:data-[slot=chat-input]:shadow-black/10 **:data-[slot=chat-input]:backdrop-blur-xl',
          className,
        )}
        {...props}
      />
    </div>
  )
}

export { ChatHistory, ChatHistoryComposer, ChatHistoryTrigger, type ChatHistoryMessage }
