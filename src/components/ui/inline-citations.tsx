import { type ReactNode, useEffect, useRef, useState } from 'react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

function openCitationExternalUrl(url: string) {
  if (!url || url === '#' || typeof window === 'undefined') return
  const tauriInvoke = (
    window as Window & {
      __TAURI_INTERNALS__?: {
        invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>
      }
    }
  ).__TAURI_INTERNALS__?.invoke
  if (typeof tauriInvoke === 'function') {
    void tauriInvoke('desktop_open_external_url', { url }).catch(() => {
      window.open(url, '_blank', 'noopener,noreferrer')
    })
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}
import { ArrowLeft, ArrowRight } from "lucide-react"

export type CitationSource = {
  name: string
  title: string
  url: string

  description?: string
  date?: string

  icon?: ReactNode
}

function normalizeCitationSource(raw: unknown): CitationSource | null {
  if (typeof raw === 'string' && raw.trim()) {
    const url = raw.trim()
    let host = 'Source'
    try {
      host = new URL(url).hostname.replace(/^www\./, '') || 'Source'
    } catch {
      // ignore invalid URL
    }
    return { name: host, title: url, url }
  }
  if (!raw || typeof raw !== 'object') return null
  const entry = raw as Partial<CitationSource> & { snippet?: string }
  const url = typeof entry.url === 'string' ? entry.url.trim() : ''
  let host = 'Source'
  if (url) {
    try {
      host = new URL(url).hostname.replace(/^www\./, '') || 'Source'
    } catch {
      // ignore invalid URL
    }
  }
  const name =
    typeof entry.name === 'string' && entry.name.trim()
      ? entry.name.trim()
      : host !== 'Source'
        ? host
        : typeof entry.title === 'string' && entry.title.trim()
          ? entry.title.trim()
          : 'Source'
  const title =
    typeof entry.title === 'string' && entry.title.trim()
      ? entry.title.trim()
      : url || name
  return {
    name,
    title,
    url: url || '#',
    description:
      typeof entry.description === 'string'
        ? entry.description
        : typeof entry.snippet === 'string'
          ? entry.snippet
          : undefined,
    date: typeof entry.date === 'string' ? entry.date : undefined,
    icon: entry.icon,
  }
}

function iconFor(url: string) {
  if (!url || url === '#') return null
  try {
    return `https://icons.duckduckgo.com/ip3/${new URL(url).hostname}.ico`
  } catch {
    return null
  }
}

function Favicon({ source, className }: { source: CitationSource; className?: string }) {
  const [failed, setFailed] = useState(false)
  const safeName = typeof source?.name === 'string' && source.name.trim() ? source.name.trim() : 'S'
  const src = iconFor(typeof source?.url === 'string' ? source.url : '')
  const mark = source?.icon ?? (src && !failed ? src : null)

  return (
    <span
      aria-hidden
      className={cn(
        'relative flex size-3.5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/10 text-[9px] leading-none font-medium text-muted-foreground',
        className,
      )}
    >
      {safeName.slice(0, 1).toUpperCase()}
      {mark === null ? null : (
        <span className="absolute inset-0 grid place-items-center bg-white">
          {typeof mark === 'string' ? (

            <img
              src={mark}
              alt=""
              loading="lazy"
              onError={() => setFailed(true)}
              className="size-[78%] object-contain"
            />
          ) : (
            mark
          )}
        </span>
      )}
    </span>
  )
}

const PAGE_MOVE =
  'flex flex-col transition-[opacity,translate,filter] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'

const PAGE_REST = {
  current: 'relative translate-x-0 opacity-100 blur-[0px]',
  before: 'absolute inset-x-0 top-0 -translate-x-2 opacity-0 blur-[3px] rtl:translate-x-2',
  after: 'absolute inset-x-0 top-0 translate-x-2 opacity-0 blur-[3px] rtl:-translate-x-2',
} as const

const PAGE_INSET = 8

function CitationFrame({ sources, at }: { sources: Array<CitationSource>; at: number }) {
  const [height, setHeight] = useState<number>()
  const pages = useRef<Array<HTMLDivElement | null>>([])

  useEffect(() => {
    const page = pages.current[at]
    if (page) setHeight(page.offsetHeight)
  }, [at])

  return (

    <div
      className="-m-2 overflow-hidden p-2 transition-[height] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      style={{ height: height === undefined ? undefined : height + PAGE_INSET * 2 }}
    >

      <div className="relative">
        {sources.map((source, index) => (

          <div
            key={index}
            ref={(node) => {
              pages.current[index] = node
            }}
            inert={index !== at}
            className={cn(
              PAGE_MOVE,
              index === at ? PAGE_REST.current : index < at ? PAGE_REST.before : PAGE_REST.after,
            )}
          >
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer noopener"
              onClick={(event) => {
                if (source.url && source.url !== '#') {
                  event.preventDefault()
                  openCitationExternalUrl(source.url)
                }
              }}
              className="group/citation -m-1 flex flex-col gap-1.5 rounded-lg p-1 transition-ring outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Favicon source={source} />
                <span className="truncate">{source.name}</span>
              </span>

              <span
                dir="auto"
                className="line-clamp-2 text-sm text-foreground group-hover/citation:underline"
              >
                {source.title}
              </span>

              {source.description ? (
                <span
                  dir="auto"
                  className="line-clamp-2 text-xs leading-[1.45] text-muted-foreground"
                >
                  {source.description}
                </span>
              ) : null}

              {source.date ? (
                <span className="text-xs text-muted-foreground/70">{source.date}</span>
              ) : null}
            </a>
          </div>
        ))}
      </div>
    </div>
  )
}

export function Citation({
  sources: rawSources,
  className,
}: {
  sources: Array<CitationSource>
  className?: string
}) {
  const [at, setAt] = useState(0)

  const sources = (Array.isArray(rawSources) ? rawSources : [])
    .map((entry) => normalizeCitationSource(entry))
    .filter((entry): entry is CitationSource => entry !== null)

  const first = sources[0]
  if (!first) return null

  const more = sources.length - 1

  return (
    <Popover>
      <PopoverTrigger

        openOnHover
        delay={220}
        closeDelay={140}
        aria-label={
          more > 0
            ? `${String(sources.length)} sources: ${sources.map(({ name }) => name).join(', ')}`
            : `Source: ${first.name}`
        }
        className={cn(

          'group/cite ms-1 inline-flex max-w-40 cursor-pointer items-center gap-1 rounded-full bg-foreground/[0.07] py-0.5 ps-1 pe-1.5 align-middle text-[11px] leading-4 text-muted-foreground transition-ring outline-none select-none focus-visible:ring-2 focus-visible:ring-ring',

          'hover:bg-foreground hover:text-background data-[popup-open]:bg-foreground data-[popup-open]:text-background',
          className,
        )}
      >

        <Favicon
          source={first}
          className="size-3 text-[8px] group-hover/cite:bg-background/20 group-hover/cite:text-background group-data-[popup-open]/cite:bg-background/20 group-data-[popup-open]/cite:text-background"
        />
        <span className="truncate">{first.name}</span>

        {more > 0 ? <span className="opacity-60">+{more}</span> : null}
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={6}

        className="w-80 gap-2 rounded-xl p-3 [&>[data-slot=popover-arrow]]:hidden"
      >
        {sources.length > 1 ? (
          <div className="flex items-center justify-between">
            <div className="-ms-1 flex items-center gap-0.5">
              {(
                [
                  ['Previous source', ArrowLeftGlyph, -1, at > 0],
                  ['Next source', ArrowRightGlyph, 1, at < sources.length - 1],
                ] as const
              ).map(([label, Icon, step, enabled]) => (
                <button
                  key={label}
                  type="button"
                  aria-label={label}
                  disabled={!enabled}
                  onClick={() => setAt((page) => page + step)}
                  className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-ring outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35"
                >
                  <Icon className="size-3.5 rtl:-scale-x-100" stroke={2} />
                </button>
              ))}
            </div>

            <span aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
              {at + 1}/{sources.length}
            </span>
          </div>
        ) : null}

        <CitationFrame sources={sources} at={Math.min(at, sources.length - 1)} />
      </PopoverContent>
    </Popover>
  )
}

type PlaceholderGlyphProps = Omit<
  import('react').ComponentPropsWithoutRef<'svg'>,
  'stroke' | 'strokeWidth' | 'children'
> & {
  stroke?: number
  size?: number
}

function ArrowLeftGlyph({ stroke = 2, ...props }: PlaceholderGlyphProps) {
  return <ArrowLeft strokeWidth={stroke} {...props} />
}

function ArrowRightGlyph({ stroke = 2, ...props }: PlaceholderGlyphProps) {
  return <ArrowRight strokeWidth={stroke} {...props} />
}
