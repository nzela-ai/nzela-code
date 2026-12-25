'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useDirection } from '@base-ui/react/direction-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ChevronLeft, ChevronRight, ExternalLinkIcon } from "lucide-react"

export type Product = {
  id: string
  title: string
  image: string

  price: number

  listPrice?: number
  currency?: string
  merchant: string

  merchantLogo?: React.ReactNode
  href: string
}

function ProductCards({
  products,
  locale,
  className,
  ...props
}: React.ComponentProps<'div'> & { products: readonly Product[]; locale?: string }) {
  const track = useRef<HTMLUListElement>(null)
  const rtl = useDirection() === 'rtl'
  const { atStart, atEnd } = useEdges(track)
  useDragScroll(track)

  const page = (step: 1 | -1) => {
    const element = track.current
    const card = element?.firstElementChild
    if (!element || !(card instanceof HTMLElement)) return
    const gap = Number.parseFloat(getComputedStyle(element).columnGap) || 0
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollBy({
      left: step * (card.offsetWidth + gap) * (rtl ? -1 : 1),
      behavior: calm ? 'auto' : 'smooth',
    })
  }

  return (
    <div data-slot="product-cards" className={cn('@container w-full', className)} {...props}>
      <div className="relative">
        <ul
          ref={track}
          tabIndex={0}
          aria-label="Products"

          data-fade-s={atStart ? undefined : ''}
          data-fade-e={atEnd ? undefined : ''}
          className="product-cards-row flex snap-x snap-mandatory scroll-ps-14 [scrollbar-width:none] gap-3 overflow-x-auto overscroll-x-contain rounded-3xl transition-ring outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-dragging:cursor-grabbing data-dragging:snap-none [&::-webkit-scrollbar]:hidden"
        >
          {products.map((product) => (
            <li key={product.id} className="w-4/5 shrink-0 snap-start @md:w-5/12 @3xl:w-2/7">
              <ProductCard product={product} locale={locale} />
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          rounded
          aria-label="Previous products"
          disabled={atStart}
          onClick={() => page(-1)}
        >
          <ChevronLeft className="rtl:-scale-x-100" aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          rounded
          aria-label="More products"
          disabled={atEnd}
          onClick={() => page(1)}
        >
          <ChevronRight className="rtl:-scale-x-100" aria-hidden />
        </Button>
      </div>
    </div>
  )
}

function useEdges(track: React.RefObject<HTMLElement | null>) {
  const [edges, setEdges] = useState({ atStart: true, atEnd: false })

  useEffect(() => {
    const element = track.current
    if (!element) return
    const read = () => {
      const traveled = Math.abs(element.scrollLeft)
      const room = element.scrollWidth - element.clientWidth
      setEdges({ atStart: traveled <= 1, atEnd: traveled >= room - 1 })
    }
    read()
    element.addEventListener('scroll', read, { passive: true })
    const resized = new ResizeObserver(read)
    resized.observe(element)
    return () => {
      element.removeEventListener('scroll', read)
      resized.disconnect()
    }
  }, [track])

  return edges
}

function useDragScroll(track: React.RefObject<HTMLElement | null>) {

  const settle = useCallback((element: HTMLElement) => {
    const origin = element.getBoundingClientRect()
    const rtl = getComputedStyle(element).direction === 'rtl'
    const padding = Number.parseFloat(getComputedStyle(element).scrollPaddingInlineStart) || 0
    const room = element.scrollWidth - element.clientWidth
    const now = Math.abs(element.scrollLeft)
    const stops = [...element.children].map((card) => {
      const box = card.getBoundingClientRect()
      const offset = rtl ? origin.right - box.right : box.left - origin.left
      return Math.min(room, Math.max(0, now + offset - padding))
    })
    const nearest = stops.reduce((best, stop) =>
      Math.abs(stop - now) < Math.abs(best - now) ? stop : best,
    )
    const release = () => {
      delete element.dataset.dragging
    }
    if (Math.abs(nearest - now) < 1) {
      release()
      return
    }
    element.addEventListener('scrollend', release, { once: true })
    element.scrollTo({ left: rtl ? -nearest : nearest, behavior: 'smooth' })
  }, [])

  useEffect(() => {
    const element = track.current
    if (!element) return
    let pointer = -1
    let startX = 0
    let from = 0
    let dragged = false

    const down = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return
      pointer = event.pointerId
      startX = event.clientX
      from = element.scrollLeft
      dragged = false
    }
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      const moved = event.clientX - startX
      if (!dragged) {
        if (Math.abs(moved) < 4) return
        dragged = true
        element.setPointerCapture(pointer)
        element.dataset.dragging = ''
      }
      element.scrollLeft = from - moved
    }
    const up = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      pointer = -1
      if (!dragged) return
      settle(element)
    }
    const click = (event: MouseEvent) => {
      if (!dragged) return
      dragged = false
      event.preventDefault()
      event.stopPropagation()
    }

    element.addEventListener('pointerdown', down)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', up)
    element.addEventListener('pointercancel', up)
    element.addEventListener('click', click, true)
    return () => {
      element.removeEventListener('pointerdown', down)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', up)
      element.removeEventListener('pointercancel', up)
      element.removeEventListener('click', click, true)
    }
  }, [track, settle])
}

function ProductCard({ product, locale }: { product: Product; locale?: string }) {
  const { title, image, price, listPrice, currency = 'USD', merchant, merchantLogo, href } = product
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency })

  const was = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    trailingZeroDisplay: 'stripIfInteger',
  })
  const off = listPrice && listPrice > price ? Math.round((1 - price / listPrice) * 100) : 0

  return (
    <article
      data-slot="product-card"

      className="flex h-full flex-col gap-3 rounded-3xl p-3 ring-1 ring-foreground/10 ring-inset"
    >

      <div className="aspect-square overflow-hidden rounded-xl bg-muted outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10">
        <img
          src={image}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full object-cover"
        />
      </div>
      <div className="flex flex-1 flex-col gap-1 px-1">
        <h3 className="line-clamp-2 min-h-10 text-sm font-medium text-pretty">{title}</h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-lg font-semibold">{money.format(price)}</span>
          {off > 0 && listPrice ? (
            <>

              <s className="relative text-sm text-muted-foreground no-underline after:absolute after:inset-x-[-2px] after:top-1/2 after:h-px after:-rotate-6 after:bg-current rtl:after:rotate-6">
                <span className="sr-only">Was </span>
                {was.format(listPrice)}
              </s>
              <Badge variant="green" size="sm">
                <span dir="ltr">{off}%</span> off
              </Badge>
            </>
          ) : null}
        </p>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {merchantLogo ? (
            <span
              aria-hidden
              className="grid size-5 shrink-0 place-items-center overflow-hidden rounded-full outline outline-1 -outline-offset-1 outline-black/10 *:size-full dark:outline-white/10"
            >
              {merchantLogo}
            </span>
          ) : null}
          {merchant}
        </p>
      </div>
      <Button
        variant="outline"
        size="lg"
        rounded
        nativeButton={false}
        render={<a href={href} target="_blank" rel="noreferrer" draggable={false} />}
        aria-label={`View product: ${title}, at ${merchant}`}
        className="w-full"
      >
        View product
        <ExternalLinkIcon data-icon="inline-end" aria-hidden />
      </Button>
    </article>
  )
}

export { ProductCards }
