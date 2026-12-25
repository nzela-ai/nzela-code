'use client'
import * as React from 'react'
import { useDirection } from '@base-ui/react/direction-provider'
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react'
import Scritto from '@scritto/react'

import { MorphPicker } from '@/components/ui/morph-picker'
import { Badge } from '@/components/ui/badge'
import { CopyCheck, useReceipt } from '@/components/ui/copy-check'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Caption,
  createTooltipHandle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipViewport,
} from '@/components/ui/tooltip'
import {
  CONVERSION_LANGUAGES,
  CURRENCY_FLAGS,
  languageOf,
  matchesLanguage,
  type ConversionLanguage,
} from '@/lib/conversion-languages'
import { convertUnit, KINDS, unitFormula, type ConversionKind } from '@/lib/conversion-units'
import { cn } from '@/lib/utils'
import { Square, VolumeX, Share } from "lucide-react"

type TipHandle = ReturnType<typeof createTooltipHandle<string>>

export type { ConversionKind, ConversionLanguage }
export type ConversionVariant = 'language' | ConversionKind | 'currency'

export const CONVERSION_VARIANTS: ReadonlyArray<{ id: ConversionVariant; label: string }> = [
  { id: 'language', label: 'Language' },
  { id: 'currency', label: 'Currency' },
  ...(Object.keys(KINDS) as ConversionKind[]).map((id) => ({ id, label: KINDS[id].label })),
]

export const CONVERSION_UNITS = KINDS

export type ConversionSide = {

  lang: string
  text: string

  reading?: string
}

export type ConversionRequest = {
  from: string
  to: string
  text: string
  reason: 'text' | 'from' | 'to' | 'swap'
}

type Base = Omit<React.ComponentProps<'div'>, 'onChange'>

type LanguageProps = Base & {
  variant?: 'language'
  from: ConversionSide
  to: ConversionSide

  onChange?: (request: ConversionRequest) => void

  pending?: boolean
  languages?: readonly ConversionLanguage[]

  flagBase?: string

  showReading?: boolean
}

export type ConversionValue = { value: number; from: string; to: string }

type UnitProps = Base & {
  variant: ConversionKind

  from: string
  to: string
  value: number
  onChange?: (next: ConversionValue) => void
  locale?: string
}

type CurrencyProps = Base & {
  variant: 'currency'

  from: string
  to: string
  value: number

  rates: Readonly<Record<string, number>>

  asOf?: React.ReactNode

  history?: Partial<Record<ConversionRange, readonly ConversionPoint[]>>
  defaultRange?: ConversionRange

  flagBase?: string
  onChange?: (next: ConversionValue) => void
  locale?: string
}

export const CONVERSION_RANGES = ['1D', '5D', '1M', '1Y', '5Y', 'Max'] as const
export type ConversionRange = (typeof CONVERSION_RANGES)[number]

export type ConversionPoint = { label: string; rates: Readonly<Record<string, number>> }

export type ConversionProps = LanguageProps | UnitProps | CurrencyProps

const FLAG_BASE = '/images/flags'

const CONTROL =
  'relative flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none transition-[background-color,color,box-shadow,scale] duration-150 ease-out after:absolute after:-inset-1.5 hover:bg-foreground/5 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.96]'

const ICON = {
  initial: { opacity: 0, scale: 0.25, filter: 'blur(4px)' },
  animate: { opacity: 1, scale: 1, filter: 'blur(0px)' },
  exit: { opacity: 0, scale: 0.25, filter: 'blur(4px)' },
  transition: { type: 'spring', duration: 0.3, bounce: 0 },
} as const

function IconFlip({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={id} {...ICON} className="flex">
        {children}
      </motion.span>
    </AnimatePresence>
  )
}

function Action({
  tip,
  label,
  className,
  ...props
}: Omit<React.ComponentProps<'button'>, 'type'> & {
  tip: TipHandle
  label: string
}) {
  return (
    <TooltipTrigger
      handle={tip}
      payload={label}
      type="button"
      aria-label={label}

      closeOnClick={false}
      className={cn(CONTROL, className)}
      {...props}
    />
  )
}

function Tip({ tip }: { tip: TipHandle }) {
  return (
    <Tooltip handle={tip}>
      {({ payload }) => (
        <TooltipContent>
          <TooltipViewport>
            <Caption>{payload ?? ''}</Caption>
          </TooltipViewport>
        </TooltipContent>
      )}
    </Tooltip>
  )
}

function useCopy(text: string) {
  const [copied, showCopied] = useReceipt()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      return
    }
    showCopied()
  }
  return [copied, copy] as const
}

const subscribeNothing = () => () => undefined

function useSpeech(text: string, lang?: string) {
  const supported = React.useSyncExternalStore(
    subscribeNothing,
    () => 'speechSynthesis' in window,
    () => false,
  )
  const [speaking, setSpeaking] = React.useState(false)
  React.useEffect(() => {
    if (!speaking) return
    return () => window.speechSynthesis.cancel()
  }, [speaking])
  const toggle = () => {
    if (speaking) {
      setSpeaking(false)
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    if (lang) utterance.lang = lang
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(utterance)
    setSpeaking(true)
  }
  return { supported, speaking, toggle }
}

function Shell({
  className,
  children,
  formula,
  ...props
}: React.ComponentProps<'div'> & { formula?: string }) {
  const [grid, height, eased] = useContentHeight()
  const still = useReducedMotion()
  return (
    <MotionConfig reducedMotion="user">
      <div data-slot="conversion" className={cn('flex flex-col gap-3', className)} {...props}>
        <div
          data-slot="conversion-card"
          className="@container rounded-2xl bg-card text-card-foreground shadow-[0_0_0_1px_var(--border)]"
        >

          <motion.div
            initial={false}
            animate={{ height }}
            transition={still || !eased ? { duration: 0 } : RESIZE}
          >
            <div ref={grid} className="grid @lg:grid-cols-2">
              {children}
            </div>
          </motion.div>
        </div>
        {formula ? <Formula>{formula}</Formula> : null}
      </div>
    </MotionConfig>
  )
}

function Formula({ children }: { children: string }) {
  return (
    <p
      data-slot="conversion-formula"
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1 ps-1"
    >
      <Badge variant="amber" size="sm">
        Formula
      </Badge>

      <span dir="ltr" className="text-[15px] text-foreground/90">
        {children}
      </span>
    </p>
  )
}

const SWIPE = { duration: 0.25, ease: [0.22, 1, 0.36, 1] } as const

const SWIPE_OUT = { duration: 0.15, ease: [0.22, 1, 0.36, 1] } as const
const SWIPE_DISTANCE = 8
const SWIPE_BLUR = 'blur(3px)'

function Pane({
  heading,
  actions,
  children,
  second,
  swipe,
  overlay,
}: {
  heading: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  second?: boolean

  swipe?: { turn: number; from: number }

  overlay?: React.ReactNode
}) {
  const arrive = (content: React.ReactNode, className?: string) =>
    swipe ? (

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={swipe.turn}
          initial={{ x: swipe.from, opacity: 0, filter: SWIPE_BLUR }}
          animate={{ x: 0, opacity: 1, filter: 'blur(0px)', transition: SWIPE }}
          exit={{ x: -swipe.from, opacity: 0, filter: SWIPE_BLUR, transition: SWIPE_OUT }}
          className={className}
        >
          {content}
        </motion.div>
      </AnimatePresence>
    ) : (
      <div className={className}>{content}</div>
    )
  return (
    <section
      data-slot={second ? 'conversion-result' : 'conversion-source'}
      className={cn(
        'relative flex min-w-0 flex-col gap-4 px-6 pt-4 pb-6',

        second ? 'border-t @lg:border-s @lg:border-t-0 @lg:ps-10.5' : '@lg:pe-10.5',
      )}
    >

      <div className="flex h-8 items-center justify-between gap-3">
        {arrive(heading, 'relative z-20 min-w-0 text-[15px] text-muted-foreground')}
        {actions ? <div className="-me-1.5 flex shrink-0 items-center gap-1">{actions}</div> : null}
      </div>
      {swipe ? arrive(children) : children}
      {overlay}
    </section>
  )
}

const RESIZE = { duration: 0.3, ease: [0.22, 1, 0.36, 1] } as const

function useContentHeight() {
  const ref = React.useRef<HTMLDivElement>(null)
  const [measure, setMeasure] = React.useState<{ height: number | 'auto'; eased: boolean }>({
    height: 'auto',
    eased: false,
  })
  React.useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const height = entry.borderBoxSize[0]?.blockSize ?? node.offsetHeight

      setMeasure((last) => ({ height, eased: last.height !== 'auto' }))
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, measure.height, measure.eased] as const
}

function Reading({ children }: { children: string }) {
  return (
    <p dir="auto" className="text-[15px] leading-relaxed text-pretty text-muted-foreground">
      {children}
    </p>
  )
}

function Words({
  side,
  dim,
  showReading = true,
}: {
  side: ConversionSide
  dim?: boolean
  showReading?: boolean
}) {
  return (
    <div
      aria-busy={dim || undefined}
      className={cn(
        'relative flex flex-col gap-3 transition-[opacity,filter] duration-200 ease-out',
        dim && 'opacity-50 blur-[2px]',
      )}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p
          key={side.text}
          lang={side.lang}
          dir="auto"
          initial={{ opacity: 0, filter: 'blur(4px)' }}
          animate={{ opacity: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, filter: 'blur(4px)', transition: { duration: 0.15 } }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="text-lg leading-relaxed text-pretty"
        >
          {side.text}
        </motion.p>
      </AnimatePresence>
      {showReading && side.reading ? <Reading>{side.reading}</Reading> : null}
    </div>
  )
}

function SourceField({
  text,
  lang,
  onText,
  onFocus,
  onBlur,
}: {
  text: string
  lang: string
  onText: (text: string) => void
  onFocus: () => void
  onBlur: () => void
}) {
  return (
    <div className="grid text-lg leading-relaxed">
      <span aria-hidden className="invisible col-start-1 row-start-1 whitespace-pre-wrap">
        {`${text} `}
      </span>
      <textarea
        aria-label="Text to translate"
        placeholder="Type to translate"
        lang={lang}
        dir="auto"
        value={text}
        rows={1}
        onChange={(event) => onText(event.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        className="col-start-1 row-start-1 resize-none overflow-hidden bg-transparent p-0 outline-none placeholder:text-muted-foreground"
      />
    </div>
  )
}

const SWAP_LABEL = {
  initial: { opacity: 0, filter: 'blur(4px)' },
  animate: { opacity: 1, filter: 'blur(0px)' },
  exit: { opacity: 0, filter: 'blur(4px)' },
  transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
} as const

function Flag({ language, base }: { language: ConversionLanguage; base: string }) {
  if (!language.flag)
    return <span aria-hidden className="size-4.5 shrink-0 rounded-full bg-muted" />
  return (
    <img
      src={`${base}/${language.flag}.svg`}
      alt=""
      width={18}
      height={18}
      draggable={false}
      decoding="async"
      className="size-4.5 shrink-0 rounded-full outline-1 -outline-offset-1 outline-black/10 select-none dark:outline-white/10"
    />
  )
}

function useWidthOf(key: string) {
  const inner = React.useRef<HTMLSpanElement>(null)
  const [width, setWidth] = React.useState<number | null>(null)
  React.useLayoutEffect(() => {
    if (inner.current) setWidth(inner.current.offsetWidth)
  }, [key])
  return [inner, width] as const
}

const PILL =
  '-ms-3 flex h-8 cursor-pointer items-center gap-1.5 rounded-full border-0 bg-foreground/[0.05] ps-3 pe-2.5 text-[15px] font-medium whitespace-nowrap text-foreground outline-ring outline-offset-2 transition-[background-color,outline-color] duration-150 ease-out [--field-focus-color:transparent] hover:bg-foreground/[0.09] focus-visible:outline-2 data-popup-open:bg-foreground/[0.09] dark:bg-foreground/[0.07] dark:hover:bg-foreground/[0.11] dark:data-popup-open:bg-foreground/[0.11]'

function PillLabel({ id, children }: { id: string; children: React.ReactNode }) {
  const [inner, width] = useWidthOf(id)
  return (
    <motion.span
      initial={false}
      animate={width === null ? undefined : { width }}
      transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
      className="relative flex h-full items-center"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={id} {...SWAP_LABEL} className="flex items-center">
          <span ref={inner} className="flex items-center gap-2 whitespace-nowrap">
            {children}
          </span>
        </motion.span>
      </AnimatePresence>
    </motion.span>
  )
}

const SEARCH_LANGUAGES = { label: 'Search languages', empty: 'No language by that name' }
const SEARCH_CURRENCIES = { label: 'Search currencies', empty: 'No currency by that name' }

const SETTLE_MS = 600

function LanguageConversion({
  variant = 'language',
  from: givenFrom,
  to: givenTo,
  onChange,
  pending = false,
  languages = CONVERSION_LANGUAGES,
  flagBase = FLAG_BASE,
  showReading = true,
  ...props
}: LanguageProps) {
  const rtl = useDirection() === 'rtl'
  const [tip] = React.useState(() => createTooltipHandle<string>())
  const [from, setFrom] = React.useState(givenFrom)
  const [to, setTo] = React.useState(givenTo)
  const [draft, setDraft] = React.useState(givenFrom.text)
  const typing = React.useRef(false)

  const [seen, setSeen] = React.useState({ givenFrom, givenTo })
  if (seen.givenFrom !== givenFrom || seen.givenTo !== givenTo) {
    setSeen({ givenFrom, givenTo })
    setFrom(givenFrom)
    setTo(givenTo)
    if (!typing.current) setDraft(givenFrom.text)
  }
  const ask = React.useRef(onChange)
  React.useEffect(() => {
    ask.current = onChange
  })
  const pair = React.useRef({ from: from.lang, to: to.lang })
  pair.current = { from: from.lang, to: to.lang }
  const asked = React.useRef(givenFrom.text)
  React.useEffect(() => {
    const text = draft.trim()
    if (text === '' || text === asked.current) return
    const timer = window.setTimeout(() => {
      asked.current = text
      ask.current?.({ ...pair.current, text, reason: 'text' })
    }, SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [draft])

  const [copied, copy] = useCopy(to.text)
  const speech = useSpeech(to.text, to.lang)
  const editable = onChange !== undefined
  const language = (code: string) => languageOf(code, languages) ?? languages[0]!
  const [turns, setTurns] = React.useState(0)

  const pick = (side: 'from' | 'to', code: string) => {
    if (code === (side === 'from' ? to.lang : from.lang)) return swap()
    const next = { ...pair.current, [side]: code }
    if (side === 'from') setFrom({ ...from, lang: code })
    else setTo({ ...to, lang: code })
    onChange?.({ ...next, text: draft.trim() || from.text, reason: side })
  }
  const swap = () => {
    setTurns((count) => count + 1)
    setFrom(to)

    const text = draft.trim() || from.text
    setTo({ ...from, text, reading: text === from.text ? from.reading : undefined })
    setDraft(to.text)
    asked.current = to.text
    onChange?.({ from: to.lang, to: from.lang, text: to.text, reason: 'swap' })
  }

  return (
    <Shell data-variant={variant} {...props}>
      <Pane
        swipe={{ turn: turns, from: rtl ? -SWIPE_DISTANCE : SWIPE_DISTANCE }}
        heading={
          <FlagPicker
            label="Translate from"
            options={languages}
            value={language(from.lang)}
            onChange={(code) => pick('from', code)}
            search={SEARCH_LANGUAGES}
            flagBase={flagBase}
            disabled={!editable}
            anchor="start"
            languages
            className="-ms-1.5"
          />
        }
      >
        {editable ? (
          <div className="flex flex-col gap-3">
            <SourceField
              text={draft}
              lang={from.lang}
              onText={setDraft}
              onFocus={() => (typing.current = true)}
              onBlur={() => (typing.current = false)}
            />

            {showReading && from.reading && draft.trim() === from.text ? (
              <Reading>{from.reading}</Reading>
            ) : null}
          </div>
        ) : (
          <Words side={from} showReading={showReading} />
        )}
      </Pane>
      <Pane
        second
        swipe={{ turn: turns, from: rtl ? SWIPE_DISTANCE : -SWIPE_DISTANCE }}
        overlay={
          editable ? (
            <SwapButton
              turns={turns}
              label={`Swap ${language(from.lang).name} and ${language(to.lang).name}`}
              onClick={swap}
              line="text"
            />
          ) : null
        }
        heading={
          <FlagPicker
            label="Translate to"
            options={languages}
            value={language(to.lang)}
            onChange={(code) => pick('to', code)}
            search={SEARCH_LANGUAGES}
            flagBase={flagBase}
            disabled={!editable}
            anchor="start"
            languages
            className="-ms-1.5"
          />
        }
        actions={
          <>
            {speech.supported ? (
              <Action
                tip={tip}
                label={speech.speaking ? 'Stop' : 'Listen'}
                aria-pressed={speech.speaking}
                disabled={pending}
                onClick={speech.toggle}
              >
                <IconFlip id={speech.speaking ? 'stop' : 'play'}>
                  {speech.speaking ? (
                    <Square size={14} aria-hidden />
                  ) : (
                    <VolumeX size={18} strokeWidth={1.8} aria-hidden />
                  )}
                </IconFlip>
              </Action>
            ) : null}
            <Action
              tip={tip}
              label={copied ? 'Copied' : 'Copy'}
              data-sound="copy"
              disabled={pending}
              onClick={copy}
            >
              <CopyCheck copied={copied} size={18} />
            </Action>
          </>
        }
      >
        <Words side={to} dim={pending} showReading={showReading} />
      </Pane>
      <Tip tip={tip} />
    </Shell>
  )
}

function SwapButton({
  turns,
  label,
  onClick,
  line,
}: {
  turns: number
  label: string
  onClick: () => void

  line: 'figure' | 'text'
}) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      onClick={onClick}
      whileTap={{ scale: 0.96 }}
      className={cn(
        'absolute start-1/2 top-0 flex size-9 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-card text-muted-foreground shadow-[0_0_0_1px_var(--border)] transition-[background-color,color,box-shadow] duration-150 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 @lg:start-0 rtl:translate-x-1/2',
        line === 'figure' ? '@lg:top-20.5' : '@lg:top-19.5',
      )}
    >
      <SwapGlyph swapped={turns % 2 === 1} />
    </motion.button>
  )
}

function SwapGlyph({ swapped }: { swapped: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="size-4 @max-lg:rotate-90"
    >
      <motion.g initial={false} animate={{ y: swapped ? 10 : 0 }} transition={SWIPE}>
        <path d="M3 7h18M6 10 3 7l3-3" />
      </motion.g>
      <motion.g initial={false} animate={{ y: swapped ? -10 : 0 }} transition={SWIPE}>
        <path d="M21 17H3M18 20l3-3-3-3" />
      </motion.g>
    </svg>
  )
}

type Scale = {
  units: ReadonlyArray<{ id: string; name: string; symbol: string }>
  convert: (value: number, from: string, to: string) => number
  formula: (value: number, from: string, to: string) => string
  format: (value: number) => string
}

const numberIn = (locale: string, digits = 6) =>
  new Intl.NumberFormat(locale, { maximumSignificantDigits: digits })

const LONG_FIGURE = 1e9
const VAST_FIGURE = 1e15

function boundedIn(locale: string, near: Intl.NumberFormat) {
  const compact = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumSignificantDigits: 4,
  })
  const scientific = new Intl.NumberFormat(locale, {
    notation: 'scientific',
    maximumSignificantDigits: 4,
  })
  return {
    format: (value: number) => {
      const size = Math.abs(value)
      if (size >= VAST_FIGURE || (size > 0 && size < 1e-6)) return scientific.format(value)
      return size >= LONG_FIGURE ? compact.format(value) : near.format(value)
    },
  }
}

function scaleFor(props: UnitProps | CurrencyProps, locale: string): Scale {
  const figures = boundedIn(locale, numberIn(locale))
  const ratio = boundedIn(locale, numberIn(locale, 4))
  if (props.variant === 'currency') {
    const { rates } = props
    const money = boundedIn(
      locale,
      new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    )
    const names = new Intl.DisplayNames(locale, { type: 'currency' })
    const convert = (value: number, from: string, to: string) =>
      (value / (rates[from] ?? 1)) * (rates[to] ?? 1)
    return {
      units: Object.keys(rates).map((code) => ({
        id: code,
        name: names.of(code) ?? code,
        symbol: code,
      })),
      convert,
      formula: (value, from, to) =>
        `${figures.format(value)} ${from} × ${ratio.format(convert(1, from, to))} = ${money.format(convert(value, from, to))} ${to}`,
      format: (value) => money.format(value),
    }
  }
  const kind = props.variant
  return {
    units: KINDS[kind].units,
    convert: (value, from, to) => convertUnit(kind, value, from, to),
    formula: (value, from, to) =>
      unitFormula(kind, value, from, to, figures.format, (each) => ratio.format(each)),
    format: (value) => figures.format(value),
  }
}

const MAX_FIGURES = 11

const parse = (text: string) => Number(text.replace(/[,\s]/g, ''))

function UnitPicker({
  units,
  value,
  onChange,
  label,
}: {
  units: Scale['units']
  value: string
  onChange: (id: string) => void
  label: string
}) {

  const [row, setRow] = React.useState(0)
  const [held, setHeld] = React.useState<string | null>(null)
  const shown = units.find((unit) => unit.id === (held ?? value)) ?? units[0]!
  return (
    <Select
      value={value}
      items={units.map((unit) => ({ value: unit.id, label: unit.name }))}
      onValueChange={(next) => onChange(next as string)}
      onOpenChange={(open) => {
        if (!open) return
        setRow(
          Math.max(
            0,
            units.findIndex((unit) => unit.id === value),
          ),
        )
        setHeld(value)
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setHeld(null)
      }}
    >
      <SelectTrigger aria-label={`${label}: ${shown.name}`} className={PILL}>
        <PillLabel id={shown.id}>{shown.name}</PillLabel>
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        side="bottom"
        align="start"
        sideOffset={-32 * (row + 1)}
        className="max-h-80 w-auto min-w-[calc(var(--anchor-width)+--spacing(10))] animate-none! overflow-hidden rounded-2xl bg-popover p-0 shadow-md ring-1 ring-foreground/10"
      >
        {units.map((unit) => (
          <SelectItem
            key={unit.id}
            value={unit.id}
            className="h-8 gap-2 rounded-none ps-3 pe-10 text-[15px] font-medium *:last:end-3 focus:bg-foreground/[0.05] dark:focus:bg-foreground/[0.08]"
          >
            {unit.name}
            <span className="font-normal text-muted-foreground">{unit.symbol}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function UnitConversion(props: UnitProps) {
  const {
    variant,
    from: givenFrom,
    to: givenTo,
    value: givenValue,
    onChange,
    locale = 'en-US',
    ...rest
  } = props
  const scale = scaleFor(props, locale)
  const [tip] = React.useState(() => createTooltipHandle<string>())
  const [from, setFrom] = React.useState(givenFrom)
  const [to, setTo] = React.useState(givenTo)
  const [text, setText] = React.useState(() => numberIn(locale).format(givenValue))

  const [exact, setExact] = React.useState<number | null>(givenValue)

  const [seen, setSeen] = React.useState({ variant, givenFrom, givenTo, givenValue })
  if (
    seen.variant !== variant ||
    seen.givenFrom !== givenFrom ||
    seen.givenTo !== givenTo ||
    seen.givenValue !== givenValue
  ) {
    setSeen({ variant, givenFrom, givenTo, givenValue })
    setFrom(givenFrom)
    setTo(givenTo)
    setText(numberIn(locale).format(givenValue))
    setExact(givenValue)
  }

  const value = exact ?? (text.trim() === '' ? 0 : parse(text))
  const valid = Number.isFinite(value)
  const result = valid ? scale.convert(value, from, to) : null
  const symbol = (id: string) => scale.units.find((unit) => unit.id === id)?.symbol ?? id
  const shown = result === null ? '–' : scale.format(result)
  const [copied, copy] = useCopy(`${shown} ${symbol(to)}`)
  const [turns, setTurns] = React.useState(0)
  const rtl = useDirection() === 'rtl'

  const report = (next: Partial<ConversionValue>) =>
    onChange?.({ value: valid ? value : 0, from, to, ...next })
  const swap = () => {
    setTurns((count) => count + 1)
    setFrom(to)
    setTo(from)
    if (result !== null) {

      setText(scale.format(result))
      setExact(result)
    }
    report({ from: to, to: from, value: result ?? 0 })
  }

  return (
    <Shell
      data-variant={variant}
      formula={valid ? scale.formula(value, from, to) : undefined}
      {...rest}
    >
      <Pane
        swipe={{ turn: turns, from: rtl ? -SWIPE_DISTANCE : SWIPE_DISTANCE }}
        heading={
          <UnitPicker
            label="Convert from"
            units={scale.units}
            value={from}
            onChange={(id) => {
              if (id === to) return swap()
              setFrom(id)
              report({ from: id })
            }}
          />
        }
      >
        <label className="flex items-baseline gap-2 text-3xl font-light tracking-tight">

          <span dir="ltr" className="inline-grid min-w-[1ch]">
            <span aria-hidden className="invisible col-start-1 row-start-1 whitespace-pre">
              {text || '0'}
            </span>
            <input
              size={1}
              inputMode="decimal"
              maxLength={MAX_FIGURES}
              autoComplete="off"
              spellCheck={false}
              aria-label={`Amount in ${scale.units.find((unit) => unit.id === from)?.name ?? from}`}
              aria-invalid={!valid || undefined}
              placeholder="0"
              value={text}
              onChange={(event) => {
                setText(event.target.value)
                setExact(null)
                const next = parse(event.target.value)
                if (Number.isFinite(next)) report({ value: next })
              }}
              className="col-start-1 row-start-1 w-0 min-w-full bg-transparent p-0 outline-none placeholder:text-muted-foreground aria-invalid:text-destructive"
            />
          </span>
          <span className="text-xl text-muted-foreground">{symbol(from)}</span>
        </label>
      </Pane>
      <Pane
        second
        swipe={{ turn: turns, from: rtl ? SWIPE_DISTANCE : -SWIPE_DISTANCE }}
        overlay={
          <SwapButton
            turns={turns}
            label={`Swap ${symbol(from)} and ${symbol(to)}`}
            onClick={swap}
            line="figure"
          />
        }
        heading={
          <UnitPicker
            label="Convert to"
            units={scale.units}
            value={to}
            onChange={(id) => {
              if (id === from) return swap()
              setTo(id)
              report({ to: id })
            }}
          />
        }
        actions={
          <Action tip={tip} label={copied ? 'Copied' : 'Copy'} data-sound="copy" onClick={copy}>
            <CopyCheck copied={copied} size={18} />
          </Action>
        }
      >
        <div className="flex flex-col gap-3">

          <output
            dir="ltr"
            aria-live="polite"
            className="flex items-baseline gap-2 text-3xl font-light tracking-tight"
          >
            {shown}
            <span className="text-xl text-muted-foreground">{symbol(to)}</span>
          </output>
        </div>
      </Pane>
      <Tip tip={tip} />
    </Shell>
  )
}

const SAMPLES = 64

function resample(values: readonly number[]) {
  if (values.length < 2) return Array.from({ length: SAMPLES }, () => values[0] ?? 0)
  return Array.from({ length: SAMPLES }, (_, index) => {
    const at = (index / (SAMPLES - 1)) * (values.length - 1)
    const low = Math.floor(at)
    const high = Math.min(values.length - 1, low + 1)
    return values[low]! + (values[high]! - values[low]!) * (at - low)
  })
}

function ticksFor(low: number, high: number) {
  const raw = Math.max((high - low) / 3, Number.EPSILON)
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 2.5, 5, 10].find((each) => each * power >= raw) ?? 10) * power
  const start = Math.floor(low / step) * step
  const end = Math.ceil(high / step) * step
  const count = Math.round((end - start) / step)
  return {
    ticks: Array.from({ length: count + 1 }, (_, index) => start + index * step),
    start,
    end,
    decimals: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)),
  }
}

const PLOT = { width: 1000, height: 200 }
const CHART_MORPH = { type: 'spring', duration: 0.5, bounce: 0 } as const

function RateChart({
  points,
  from,
  to,
  locale,
}: {
  points: readonly ConversionPoint[]
  from: string
  to: string
  locale: string
}) {
  const gradient = React.useId()
  const values = points.map(
    (point) => (point.rates[to] ?? Number.NaN) / (point.rates[from] ?? Number.NaN),
  )
  const drawn = resample(values)
  const scale = ticksFor(Math.min(...values), Math.max(...values))
  const x = (index: number) => (index / (SAMPLES - 1)) * PLOT.width
  const y = (value: number) =>
    PLOT.height * (1 - (value - scale.start) / Math.max(scale.end - scale.start, Number.EPSILON))
  const line = drawn
    .map((value, index) => `${index === 0 ? 'M' : 'L'}${x(index)} ${y(value)}`)
    .join('')
  const rising = (values.at(-1) ?? 0) >= (values[0] ?? 0)
  const tick = new Intl.NumberFormat(locale, {
    minimumFractionDigits: scale.decimals,
    maximumFractionDigits: scale.decimals,
  })
  const exact = new Intl.NumberFormat(locale, { maximumSignificantDigits: 5 })
  const [hover, setHover] = React.useState<number | null>(null)

  const [jump, setJump] = React.useState(false)
  const [seen, setSeen] = React.useState(points)
  if (seen !== points) {
    setSeen(points)
    setJump(false)
  }
  const at = hover ?? values.length - 1
  const plot = React.useRef<HTMLDivElement>(null)
  const share = (index: number) => (index / Math.max(1, values.length - 1)) * 100
  const top = (value: number) => (y(value) / PLOT.height) * 100
  const dates = [0.2, 0.5, 0.8].map((fraction) => Math.round(fraction * (values.length - 1)))

  return (

    <div
      dir="ltr"
      className={cn('relative h-52 ps-11 pb-7', rising ? 'text-success' : 'text-destructive')}

      onPointerMove={(event) => {
        const box = plot.current?.getBoundingClientRect()
        if (!box) return
        const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
        setHover(Math.round(fraction * (values.length - 1)))
      }}
      onPointerLeave={() => {
        setHover(null)
        setJump(true)
      }}
    >
      <div className="absolute inset-x-0 top-0 bottom-7">
        <AnimatePresence initial={false}>
          {scale.ticks.map((value) => (
            <motion.div
              key={value}
              initial={{ opacity: 0, top: `${top(value)}%` }}
              animate={{ opacity: 1, top: `${top(value)}%` }}
              exit={{ opacity: 0 }}
              transition={CHART_MORPH}
              className="absolute inset-x-0 flex h-0 items-center gap-2"
            >
              <span className="w-9 text-end text-xs text-muted-foreground">
                {tick.format(value)}
              </span>
              <span className="h-px flex-1 bg-border" />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div
        ref={plot}
        className="absolute start-11 end-0 top-0 bottom-7 cursor-crosshair touch-none"
      >
        <svg
          viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
          aria-hidden
        >
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity={0.18} />
              <stop offset="1" stopColor="currentColor" stopOpacity={0} />
            </linearGradient>
          </defs>
          <motion.path
            initial={false}
            animate={{ d: `${line}L${PLOT.width} ${PLOT.height}L0 ${PLOT.height}Z` }}
            transition={CHART_MORPH}
            fill={`url(#${gradient})`}
          />
          <motion.path
            initial={false}
            animate={{ d: line }}
            transition={CHART_MORPH}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {hover === null ? null : (
          <span
            aria-hidden
            className="absolute inset-y-0 border-s border-dashed border-foreground/30"
            style={{ left: `${share(hover)}%` }}
          />
        )}
        <motion.span
          aria-hidden
          initial={false}
          animate={{ left: `${share(at)}%`, top: `${top(values[at] ?? 0)}%` }}
          transition={hover === null && !jump ? CHART_MORPH : { duration: 0 }}
          className="absolute size-2.5 -translate-1/2 rounded-full bg-current ring-2 ring-card"
        />
        <AnimatePresence>
          {hover === null ? null : (
            <motion.span
              initial={{ opacity: 0, filter: 'blur(2px)' }}
              animate={{ opacity: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, filter: 'blur(2px)' }}
              transition={{ duration: 0.15 }}
              className="pointer-events-none absolute top-0 flex -translate-x-1/2 -translate-y-1/2 items-baseline gap-2 rounded-md bg-popover px-3 py-1.5 text-sm whitespace-nowrap text-popover-foreground shadow-md ring-1 ring-foreground/10"
              style={{ left: `clamp(4.5rem, ${share(hover)}%, calc(100% - 4.5rem))` }}
            >
              <span>{exact.format(values[hover] ?? 0)}</span>
              <span className="text-muted-foreground">{points[hover]?.label}</span>
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="absolute start-11 end-0 bottom-0 h-6">
        <AnimatePresence initial={false}>
          {dates.map((index, place) => (
            <motion.span
              key={`${place}-${points[index]?.label}`}
              initial={{ opacity: 0, filter: 'blur(2px)' }}
              animate={{ opacity: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, filter: 'blur(2px)' }}
              transition={{ duration: 0.25 }}
              className="absolute top-0 flex -translate-x-1/2 flex-col items-center gap-1 text-xs whitespace-nowrap text-muted-foreground"
              style={{ left: `${share(index)}%` }}
            >
              <span className="h-1.5 w-px bg-border" />
              {points[index]?.label}
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

function MoneyRow({
  text,
  onText,
  code,
  onCode,
  options,
  label,
  flagBase,
}: {
  text: string
  onText: (text: string) => void
  code: string
  onCode: (code: string) => void
  options: readonly ConversionLanguage[]
  label: string
  flagBase: string
}) {
  const chosen = options.find((option) => option.code === code) ?? options[0]!
  const name = chosen.name
  return (

    <div
      data-slot="conversion-money-row"
      className="col-span-2 grid h-14 grid-cols-subgrid items-center rounded-xl shadow-[inset_0_0_0_1px_var(--border)] transition-shadow duration-150 has-[>input:focus]:shadow-[inset_0_0_0_1.5px_var(--ring)]"
    >
      <input
        inputMode="decimal"
        maxLength={MAX_FIGURES}
        autoComplete="off"
        spellCheck={false}
        dir="ltr"
        aria-label={`${label} in ${name}`}
        placeholder="0"
        value={text}
        onChange={(event) => onText(event.target.value)}
        className="h-full min-w-0 flex-1 bg-transparent ps-4 text-lg outline-none placeholder:text-muted-foreground"
      />

      <div className="flex h-14 items-center justify-end ps-3.5 pe-2">
        <FlagPicker
          label={`${label} currency`}
          options={options}
          value={chosen}
          onChange={onCode}
          search={SEARCH_CURRENCIES}
          flagBase={flagBase}
        />
      </div>
    </div>
  )
}

const filterLanguages = (options: readonly ConversionLanguage[], query: string) =>
  options.filter((option) => matchesLanguage(option, query))

function FlagPicker({
  options,
  value,
  onChange,
  label,
  search,
  flagBase,
  anchor,
  languages = false,
  disabled,
  className,
}: {
  options: readonly ConversionLanguage[]
  value: ConversionLanguage
  onChange: (code: string) => void
  label: string
  search: { label: string; empty: string }
  flagBase: string
  anchor?: 'start' | 'end'

  languages?: boolean
  disabled?: boolean
  className?: string
}) {
  const face = (
    <>
      <Flag language={value} base={flagBase} />
      {value.name}
    </>
  )
  return (
    <MorphPicker
      options={options}
      value={value}
      onValueChange={(next) => onChange(next.code)}
      filter={filterLanguages}
      label={`${label}: ${value.name}`}
      search={search}
      anchor={anchor}
      within='[data-slot="conversion-money-row"], [data-slot="conversion-source"], [data-slot="conversion-result"]'
      disabled={disabled}
      className={className}
      settled={<span className="flex items-center gap-2 whitespace-nowrap">{face}</span>}
      row={(option) => (
        <>
          <Flag language={option} base={flagBase} />
          <span className="shrink-0">{option.name}</span>
          {languages && option.native !== option.name ? (
            <span lang={option.code} className="min-w-0 truncate text-muted-foreground">
              {option.native}
            </span>
          ) : null}
        </>
      )}
    >
      <PillLabel id={value.code}>{face}</PillLabel>
    </MorphPicker>
  )
}

function CurrencyConversion({
  variant,
  from: givenFrom,
  to: givenTo,
  value: givenValue,
  rates,
  asOf,
  history,
  defaultRange,
  onChange,
  locale = 'en-US',
  flagBase = FLAG_BASE,
  className,
  ...props
}: CurrencyProps) {
  const scale = scaleFor(
    { variant, from: givenFrom, to: givenTo, value: givenValue, rates },
    locale,
  )
  const [tip] = React.useState(() => createTooltipHandle<string>())
  const [from, setFrom] = React.useState(givenFrom)
  const [to, setTo] = React.useState(givenTo)

  const [typed, setTyped] = React.useState<{ side: 'from' | 'to'; text: string }>(() => ({
    side: 'from',
    text: numberIn(locale).format(givenValue),
  }))
  const [seen, setSeen] = React.useState({ givenFrom, givenTo, givenValue })
  if (seen.givenFrom !== givenFrom || seen.givenTo !== givenTo || seen.givenValue !== givenValue) {
    setSeen({ givenFrom, givenTo, givenValue })
    setFrom(givenFrom)
    setTo(givenTo)
    setTyped({ side: 'from', text: numberIn(locale).format(givenValue) })
  }
  const currencies = scale.units.map((unit) => ({
    code: unit.id,
    name: unit.name,
    native: unit.id,
    flag: CURRENCY_FLAGS[unit.id],
  }))
  const rate = scale.convert(1, from, to)
  const entered = typed.text.trim() === '' ? 0 : parse(typed.text)
  const valid = Number.isFinite(entered)
  const amount = valid ? (typed.side === 'from' ? entered : entered / rate) : null
  const result = amount === null ? null : amount * rate
  const money = (value: number | null) => (value === null ? '' : scale.format(value))
  const name = (code: string) => scale.units.find((unit) => unit.id === code)?.name ?? code
  const ranges = CONVERSION_RANGES.filter((range) => (history?.[range]?.length ?? 0) > 1)
  const [range, setRange] = React.useState<ConversionRange | undefined>(
    defaultRange && ranges.includes(defaultRange)
      ? defaultRange
      : (ranges.find((each) => each === '1M') ?? ranges[0]),
  )
  const points = range ? history?.[range] : undefined
  const summary = `${money(amount)} ${from} = ${money(result)} ${to}`
  const [copied, copy] = useCopy(summary)

  const report = (next: Partial<ConversionValue>) =>
    onChange?.({ value: amount ?? 0, from, to, ...next })

  const pickCurrency = (side: 'from' | 'to', code: string) => {
    const pair =
      side === 'from'
        ? { from: code, to: code === to ? from : to }
        : { from: code === from ? to : from, to: code }
    setFrom(pair.from)
    setTo(pair.to)
    report(pair)
  }
  const share = () => {
    if ('share' in navigator) navigator.share({ text: summary }).catch(() => undefined)
    else void copy()
  }

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-slot="conversion"
        data-variant={variant}
        className={cn('flex flex-col gap-3', className)}
        {...props}
      >
        <div
          data-slot="conversion-card"
          className="@container rounded-2xl bg-card p-6 text-card-foreground shadow-[0_0_0_1px_var(--border)]"
        >
          <div
            className={cn(
              'grid gap-x-8 gap-y-6',
              points && '@lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]',
            )}
          >
            <div className="flex min-w-0 flex-col">
              <p className="text-[15px] text-muted-foreground">
                {amount === null ? '–' : boundedIn(locale, numberIn(locale)).format(amount)}{' '}
                {name(from)} equals
              </p>
              <p className="mt-1 text-4xl leading-tight font-light tracking-tight text-balance">
                <span dir="ltr" className="inline-block">
                  <Scritto
                    value={money(result) || '–'}
                    transition={{ duration: 350, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                  />
                </span>{' '}
                {name(to)}
              </p>
              {asOf ? (
                <p className="mt-3 text-sm text-pretty text-muted-foreground">{asOf}</p>
              ) : null}
              <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto] gap-y-3">
                <MoneyRow
                  label="Amount"
                  options={currencies}
                  flagBase={flagBase}
                  text={typed.side === 'from' ? typed.text : money(amount)}
                  onText={(text) => {
                    setTyped({ side: 'from', text })
                    if (Number.isFinite(parse(text))) report({ value: parse(text) })
                  }}
                  code={from}
                  onCode={(code) => pickCurrency('from', code)}
                />
                <MoneyRow
                  label="Converted amount"
                  options={currencies}
                  flagBase={flagBase}
                  text={typed.side === 'to' ? typed.text : money(result)}
                  onText={(text) => {
                    setTyped({ side: 'to', text })
                    if (Number.isFinite(parse(text))) report({ value: parse(text) / rate })
                  }}
                  code={to}
                  onCode={(code) => pickCurrency('to', code)}
                />
              </div>
            </div>
            {points && range ? (
              <div className="flex min-w-0 flex-col gap-7">
                <div className="flex items-center justify-between gap-3">
                  <SlidingTabs
                    tabs={ranges.map((each) => ({ id: each, label: each }))}
                    value={range}
                    onChange={setRange}
                    flat
                    className="text-sm"
                    pillClassName="bg-muted shadow-none"
                    tabClassName="px-2.5 py-1"
                    activeTabClassName="text-foreground"
                  />
                  <Action
                    tip={tip}
                    label={copied ? 'Copied' : 'Share'}
                    data-sound="copy"
                    onClick={share}
                  >
                    <IconFlip id={copied ? 'copied' : 'share'}>
                      <Share size={18} strokeWidth={1.8} aria-hidden />
                    </IconFlip>
                  </Action>
                </div>
                <RateChart points={points} from={from} to={to} locale={locale} />
              </div>
            ) : null}
          </div>
        </div>
        {amount === null ? null : <Formula>{scale.formula(amount, from, to)}</Formula>}
        <Tip tip={tip} />
      </div>
    </MotionConfig>
  )
}

function Conversion(props: ConversionProps) {
  if (isLanguage(props)) return <LanguageConversion {...props} />
  if (props.variant === 'currency') return <CurrencyConversion {...props} />
  return <UnitConversion {...props} />
}

const isLanguage = (props: ConversionProps): props is LanguageProps =>
  props.variant === undefined || props.variant === 'language'

export { Conversion, CONVERSION_LANGUAGES }
