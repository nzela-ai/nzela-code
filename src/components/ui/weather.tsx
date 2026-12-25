'use client'

import * as React from 'react'
import { useDirection } from '@base-ui/react/direction-provider'
import { AnimatePresence, MotionConfig, motion, type Variants } from 'motion/react'
import Scritto from '@scritto/react'

import { SlidingTabs } from '@/components/ui/sliding-tabs'
import { cn } from '@/lib/utils'

export const WEATHER_CONDITIONS = [
  { id: 'sunny', label: 'Sunny' },
  { id: 'partly-sunny', label: 'Partly sunny' },
  { id: 'cloud', label: 'Cloudy' },
  { id: 'cloudy-day', label: 'Cloudy day' },
  { id: 'sun-shower', label: 'Sun shower' },
  { id: 'sunny-rainbow', label: 'Sunny rainbow' },
  { id: 'rainbow', label: 'Rainbow' },
  { id: 'light-rain', label: 'Light rain' },
  { id: 'rain-drops', label: 'Rain' },
  { id: 'rain-umbrella', label: 'Rain umbrella' },
  { id: 'storm', label: 'Storm' },
  { id: 'strong-wind', label: 'Strong wind' },
  { id: 'snow-cloud', label: 'Snow' },
  { id: 'snowflake', label: 'Snowflake' },
  { id: 'clear-night', label: 'Clear night' },
  { id: 'cloudy-night', label: 'Cloudy night' },
  { id: 'cloudy-stars', label: 'Cloudy with stars' },
  { id: 'rainy-night', label: 'Rainy night' },
  { id: 'star', label: 'Starry' },
  { id: 'eclipse', label: 'Eclipse' },
] as const

export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number]['id']

export type WeatherHour = {

  time: string

  temperature: number

  precipitation: number

  wind: number

  gusts?: number

  windDirection?: number

  humidity?: number
  condition?: WeatherCondition
}

export type WeatherDay = {

  day: string

  name?: string
  condition: WeatherCondition

  high: number
  low: number

  hours?: readonly WeatherHour[]
}

type Unit = 'F' | 'C'
type Metric = 'temperature' | 'precipitation' | 'wind'

type WeatherProps = Omit<React.ComponentProps<'div'>, 'title'> & {
  condition: WeatherCondition

  temperature: number
  precipitation: number
  humidity: number

  wind: number
  title?: React.ReactNode

  time?: React.ReactNode
  hours: readonly WeatherHour[]
  days?: readonly WeatherDay[]

  onDayChange?: (index: number) => void
  unit?: Unit
  defaultUnit?: Unit
  onUnitChange?: (unit: Unit) => void

  iconBase?: string
}

const toUnit = (fahrenheit: number, unit: Unit) =>
  Math.round(unit === 'F' ? fahrenheit : ((fahrenheit - 32) * 5) / 9)
const inSpeed = (mph: number, unit: Unit) => Math.round(unit === 'F' ? mph : mph * 1.609)
const speed = (mph: number, unit: Unit) =>
  unit === 'F' ? `${Math.round(mph)} mph` : `${Math.round(mph * 1.609)} km/h`
const labelOf = (condition: WeatherCondition) =>
  WEATHER_CONDITIONS.find((entry) => entry.id === condition)?.label ?? condition

const EVERY = 3

const METRICS: { id: Metric; label: string }[] = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'precipitation', label: 'Precipitation' },
  { id: 'wind', label: 'Wind' },
]

function curve(points: Array<[number, number]>) {
  if (points.length === 0) return ''
  let d = `M${points[0]![0]} ${points[0]![1]}`
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index]!
    const p1 = points[index]!
    const p2 = points[index + 1]!
    const p3 = points[index + 2] ?? p2
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += `C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${p2[0]} ${p2[1]}`
  }
  return d
}

const PAGE: Variants = {
  enter: (step: number) => ({ x: step * 24, opacity: 0, filter: 'blur(3px)' }),
  shown: {
    x: 0,
    opacity: 1,
    filter: 'blur(0px)',
    transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
  },
  leave: (step: number) => ({
    x: step * -24,
    opacity: 0,
    filter: 'blur(3px)',
    transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
  }),
}

const CHART = { width: 1000, height: 120, top: 28 }

const MORPH = { type: 'spring', duration: 0.5, bounce: 0 } as const

const LABEL_MORPH = { transition: { duration: 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' } }

function Chart({
  hours,
  metric,
  unit,
  picked,
  onPick,
}: {
  hours: readonly WeatherHour[]
  metric: Metric
  unit: Unit
  picked: number
  onPick: (index: number) => void
}) {
  if (metric === 'wind')
    return <WindChart hours={hours} unit={unit} picked={picked} onPick={onPick} />
  const values = hours.map((hour) =>
    metric === 'temperature' ? hour.temperature : hour.precipitation,
  )
  const low = metric === 'precipitation' ? 0 : Math.min(...values) - 4
  const high = metric === 'precipitation' ? 100 : Math.max(...values) + 2
  const x = (index: number) => (index / Math.max(1, hours.length - 1)) * CHART.width
  const y = (value: number) =>
    CHART.top + (1 - (value - low) / Math.max(1, high - low)) * (CHART.height - CHART.top)
  const points = values.map((value, index) => [x(index), y(value)] as [number, number])
  const line = curve(points)
  const tint =
    metric === 'temperature'
      ? 'fill-amber-400/25 stroke-amber-400'
      : 'fill-sky-400/25 stroke-sky-400'

  return (
    <div className="relative h-36">
      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        preserveAspectRatio="none"
        className="absolute inset-x-0 top-0 h-30 w-full"
        aria-hidden
      >
        <motion.path
          initial={false}
          animate={{ d: `${line}L${CHART.width} ${CHART.height}L0 ${CHART.height}Z` }}
          transition={MORPH}
          className={cn(tint, 'stroke-none')}
        />
        <motion.path
          initial={false}
          animate={{ d: line }}
          transition={MORPH}
          className={cn(tint, 'fill-none')}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {hours.map((hour, index) => {
        if (index % EVERY !== 0) return null
        const value = values[index]!
        const left = `${(x(index) / CHART.width) * 100}%`
        const on = index === picked
        return (
          <motion.button
            key={hour.time}
            type="button"
            aria-pressed={on}
            aria-label={`${hour.time}: ${
              metric === 'temperature' ? `${toUnit(value, unit)}°` : `${value}% chance of rain`
            }`}
            onClick={() => onPick(index)}
            initial={false}

            animate={{ top: y(value) - 22 }}
            transition={MORPH}
            className={cn(
              'absolute flex items-center gap-1 rounded-sm text-xs outline-offset-2 outline-ring transition-colors duration-150 after:absolute after:-inset-2 focus-visible:outline-2',
              index !== 0 && '-translate-x-1/2',
              index % (EVERY * 2) !== 0 && 'max-sm:hidden',
              on ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
            style={{ left }}
          >
            <Scritto
              value={metric === 'temperature' ? String(toUnit(value, unit)) : `${value}%`}
              {...LABEL_MORPH}
            />
          </motion.button>
        )
      })}
    </div>
  )
}

const WIND = { top: 30, bottom: 140, height: 144 }

function WindChart({
  hours,
  unit,
  picked,
  onPick,
}: {
  hours: readonly WeatherHour[]
  unit: Unit
  picked: number
  onPick: (index: number) => void
}) {
  const winds = hours.map((hour) => inSpeed(hour.wind, unit))
  const gusts = hours.every((hour) => hour.gusts !== undefined)
    ? hours.map((hour) => inSpeed(hour.gusts!, unit))
    : undefined
  const fastest = Math.max(1, ...winds, ...(gusts ?? []))
  const step = fastest <= 20 ? 5 : fastest <= 40 ? 10 : 20
  const ceiling = Math.ceil(fastest / step) * step
  const ticks = Array.from({ length: ceiling / step + 1 }, (_, index) => index * step)
  const x = (index: number) => (index / Math.max(1, hours.length - 1)) * CHART.width
  const y = (value: number) => WIND.bottom - (value / ceiling) * (WIND.bottom - WIND.top)
  const line = (values: number[]) => curve(values.map((value, index) => [x(index), y(value)]))
  const wind = line(winds)
  const at = Math.min(picked, hours.length - 1)

  return (
    <div className="relative h-36">
      <AnimatePresence initial={false}>
        {ticks.map((tick) => (
          <motion.div
            key={tick}
            initial={{ opacity: 0, top: y(tick) }}
            animate={{ opacity: 1, top: y(tick) }}
            exit={{ opacity: 0 }}
            transition={MORPH}
            className="absolute inset-x-0 border-t border-border/60"
          >
            <span className="absolute end-0 bottom-0.5 text-xs text-muted-foreground">{tick}</span>
          </motion.div>
        ))}
      </AnimatePresence>

      <div className="absolute inset-y-0 start-0 end-(--wind-gutter)">
        <svg
          viewBox={`0 0 ${CHART.width} ${WIND.height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          aria-hidden
        >
          <motion.path
            initial={false}
            animate={{ d: `${wind}L${CHART.width} ${WIND.bottom}L0 ${WIND.bottom}Z` }}
            transition={MORPH}
            className="fill-teal-400/15"
          />
          {gusts && (
            <motion.path
              initial={false}
              animate={{ d: line(gusts) }}
              transition={MORPH}
              className="fill-none stroke-teal-400/45"
              strokeWidth={3}
              strokeDasharray="5 7"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <motion.path
            initial={false}
            animate={{ d: wind }}
            transition={MORPH}
            className="fill-none stroke-teal-400"
            strokeWidth={3}
            strokeDasharray="5 7"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <motion.span
          initial={false}
          animate={{ left: `${(x(at) / CHART.width) * 100}%`, top: y(winds[at] ?? 0) }}
          transition={MORPH}
          className={cn(
            'absolute size-2.5 -translate-y-1/2 rounded-full bg-teal-400 ring-2 ring-card',
            at === 0 ? '' : at === hours.length - 1 ? '-translate-x-full' : '-translate-x-1/2',
          )}
          aria-hidden
        />
        {hours.map((hour, index) => {
          if (index % EVERY !== 0) return null
          const on = index === picked
          return (
            <button
              key={hour.time}
              type="button"
              aria-pressed={on}
              aria-label={`${hour.time}: ${speed(hour.wind, unit)}${
                hour.gusts === undefined ? '' : `, gusts ${speed(hour.gusts, unit)}`
              }`}
              onClick={() => onPick(index)}
              className={cn(
                'absolute top-0 rounded-sm outline-offset-2 outline-ring transition-colors duration-150 after:absolute after:-inset-2 focus-visible:outline-2',
                index !== 0 && '-translate-x-1/2',
                index % (EVERY * 2) !== 0 && 'max-sm:hidden',
                on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              style={{ left: `${(x(index) / CHART.width) * 100}%` }}
            >
              <motion.svg
                viewBox="0 0 16 16"
                initial={false}
                animate={{ rotate: hour.windDirection ?? 0 }}
                transition={MORPH}
                className="size-4"
                aria-hidden
              >
                <path
                  d="M8 13.5v-11M4 6.5l4-4 4 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={on ? 2.2 : 1.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </motion.svg>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Weather({
  condition,
  temperature,
  precipitation,
  humidity,
  wind,
  title = 'Weather',
  time,
  hours,
  days = [],
  onDayChange,
  unit: controlled,
  defaultUnit = 'F',
  onUnitChange,
  iconBase = '/images/weather',
  className,
  ...props
}: WeatherProps) {
  const [uncontrolled, setUncontrolled] = React.useState<Unit>(defaultUnit)
  const unit = controlled ?? uncontrolled
  const [metric, setMetric] = React.useState<Metric>('temperature')
  const [chosen, setChosen] = React.useState(0)
  const highlight = React.useId()

  const flip = useDirection() === 'rtl' ? -1 : 1
  const [step, setStep] = React.useState(1)
  const pageTo = (from: number, to: number) => setStep((Math.sign(to - from) || 1) * flip)
  const showMetric = (next: Metric) => {
    pageTo(
      METRICS.findIndex((each) => each.id === metric),
      METRICS.findIndex((each) => each.id === next),
    )
    setMetric(next)
  }
  const shownHours = days[chosen]?.hours ?? hours

  const [hour, setHour] = React.useState<number | null>(null)
  const showDay = (next: number) => {
    setChosen(next)
    onDayChange?.(next)
    const length = (days[next]?.hours ?? hours).length
    setHour(next === 0 ? null : Math.round(length / 2 / EVERY) * EVERY)
  }
  const day = days[chosen]
  const at = hour === null ? undefined : shownHours[hour]
  const now = at
    ? {
        condition: at.condition ?? day?.condition ?? condition,
        temperature: at.temperature,
        precipitation: at.precipitation,
        humidity: at.humidity ?? humidity,
        wind: at.wind,
        time: `${day?.name ?? day?.day ?? ''} ${at.time}`.trim(),
      }
    : { condition, temperature, precipitation, humidity, wind, time }

  const setUnit = (next: Unit) => {
    setUncontrolled(next)
    onUnitChange?.(next)
  }
  const icon = (id: WeatherCondition) => `${iconBase}/${id}.webp`

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-slot="weather"
        className={cn(
          'flex flex-col gap-5 rounded-3xl bg-card p-5 text-card-foreground shadow-[0_0_0_1px_var(--border)]',
          className,
        )}
        {...props}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex items-center gap-4">

            <AnimatePresence mode="popLayout" initial={false}>
              <motion.img
                key={now.condition}
                src={icon(now.condition)}
                alt=""
                width={96}
                height={96}
                draggable={false}
                decoding="async"
                initial={{ opacity: 0, scale: 0.9, filter: 'blur(4px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.9, filter: 'blur(4px)' }}
                transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
                className="size-14 shrink-0 select-none sm:size-16"
              />
            </AnimatePresence>
            <div className="flex items-start gap-2">

              <span
                dir="ltr"
                className="text-5xl leading-none font-light tracking-tight tabular-nums"
              >
                <Scritto
                  value={String(
                    metric === 'wind' ? inSpeed(now.wind, unit) : toUnit(now.temperature, unit),
                  )}
                  transition={{ duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              </span>
              <div
                role="group"
                aria-label="Unit"
                className="mt-0.5 flex items-center text-sm leading-none"
              >
                {(['F', 'C'] as const).map((each, index) => (
                  <React.Fragment key={each}>
                    {index > 0 && <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />}
                    <button
                      type="button"
                      aria-pressed={unit === each}
                      onClick={() => setUnit(each)}
                      className={cn(
                        'rounded-sm outline-offset-2 outline-ring transition-colors duration-150 focus-visible:outline-2',
                        unit === each
                          ? 'text-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >

                      <Scritto
                        value={metric === 'wind' ? (each === 'F' ? 'MPH' : 'KMPH') : `°${each}`}
                        transition={{ duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                      />
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>
            <dl className="ms-2 grid gap-0.5 text-xs text-muted-foreground max-sm:hidden">
              <div>
                <dt className="inline">Precipitation: </dt>
                <dd className="inline tabular-nums">{now.precipitation}%</dd>
              </div>
              <div>
                <dt className="inline">Humidity: </dt>
                <dd className="inline tabular-nums">{now.humidity}%</dd>
              </div>
              <div>
                <dt className="inline">Wind: </dt>
                <dd className="inline">{speed(now.wind, unit)}</dd>
              </div>
            </dl>
          </div>
          <div className="text-end max-sm:w-full max-sm:text-start">
            <p className="text-lg leading-tight">{title}</p>
            {now.time && <p className="text-sm text-muted-foreground">{now.time}</p>}
            <p className="text-sm text-muted-foreground">{labelOf(now.condition)}</p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <SlidingTabs
            tabs={METRICS}
            value={metric}
            onChange={showMetric}
            indicator="underline"
            className="self-start text-sm"
            pillClassName="z-[1] bg-amber-400"
            activeTabClassName="text-foreground"
            tabClassName="px-1 pb-2.5 me-6"
          />

          <div dir="ltr" className="overflow-x-clip [--wind-gutter:--spacing(7)]">
            <AnimatePresence mode="popLayout" initial={false} custom={step}>
              <motion.div
                key={metric}
                custom={step}
                variants={PAGE}
                initial="enter"
                animate="shown"
                exit="leave"
              >
                <Chart
                  hours={shownHours}
                  metric={metric}
                  unit={unit}
                  picked={hour ?? 0}
                  onPick={setHour}
                />
              </motion.div>
            </AnimatePresence>
            <div
              className={cn(
                'relative mt-1 h-5 text-sm text-muted-foreground transition-[margin-inline-end] duration-250 ease-out',
                metric === 'wind' && 'me-(--wind-gutter)',
              )}
            >
              {shownHours.map((hour, index) =>
                index % EVERY === 0 ? (
                  <span
                    key={hour.time}
                    className={cn(
                      'absolute whitespace-nowrap',
                      index === 0 ? '' : '-translate-x-1/2',
                      index % (EVERY * 2) !== 0 && 'max-sm:hidden',
                    )}
                    style={{ left: `${(index / Math.max(1, shownHours.length - 1)) * 100}%` }}
                  >
                    {hour.time}
                  </span>
                ) : null,
              )}
            </div>
          </div>
        </div>

        {days.length > 0 && (
          <div aria-hidden data-slot="weather-separator" className="-mx-5 border-t" />
        )}

        {days.length > 0 && (
          <div
            role="radiogroup"
            aria-label="Day"
            className="isolate -mx-1.5 flex [scrollbar-width:none] gap-1 overflow-x-auto px-1.5 [&::-webkit-scrollbar]:hidden"
          >
            {days.map((day, index) => (
              <button
                key={`${day.day}-${index}`}
                type="button"
                role="radio"
                aria-checked={index === chosen}
                aria-label={`${day.day}, ${labelOf(day.condition)}, high ${toUnit(day.high, unit)}°, low ${toUnit(day.low, unit)}°`}
                onClick={() => showDay(index)}
                className="group relative flex min-w-15 flex-1 rounded-xl px-1.5 py-2.5 outline-offset-2 outline-ring focus-visible:outline-2"
              >

                {index === chosen && (
                  <motion.span
                    layoutId={`${highlight}-day`}
                    transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                    className="absolute inset-0 -z-10 rounded-xl bg-muted"
                  />
                )}

                <span className="flex flex-1 flex-col items-center gap-1 transition-transform duration-150 ease-out group-active:scale-97 motion-reduce:transition-none">
                  <span className="text-sm">{day.day}</span>
                  <img
                    src={icon(day.condition)}
                    alt=""
                    width={40}
                    height={40}
                    draggable={false}
                    loading="lazy"
                    decoding="async"
                    className="size-10 select-none"
                  />
                  <span className="flex gap-1.5 text-sm">
                    <span>{toUnit(day.high, unit)}°</span>
                    <span className="text-muted-foreground">{toUnit(day.low, unit)}°</span>
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </MotionConfig>
  )
}

export { Weather }
