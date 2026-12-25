import { useEffect, useMemo, useRef, useState } from 'react'

const WHITESPACE = /(\s+)/

export const countWords = (text: string) =>
  text.split(WHITESPACE).filter((part) => part.trim()).length

export function useStreamingPace(
  total: number,
  {
    wordMs,
    delay = 0,
    onRevealed,
  }: { wordMs?: number; delay?: number; onRevealed?: () => void } = {},
) {
  const paced = wordMs !== undefined && wordMs > 0
  const [shown, setShown] = useState(0)
  const revealed = useRef(onRevealed)
  revealed.current = onRevealed

  useEffect(() => {
    if (!paced || shown >= total) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(total)
      return
    }
    const timer = window.setTimeout(
      () => setShown((count) => count + 1),
      shown === 0 ? delay : wordMs,
    )
    return () => window.clearTimeout(timer)
  }, [paced, shown, total, wordMs, delay])

  const showing = paced ? Math.min(shown, total) : total

  const reported = useRef(0)
  useEffect(() => {
    if (total === 0 || showing < total || reported.current === total) return
    reported.current = total
    revealed.current?.()
  }, [showing, total])

  return showing
}

export function StreamingText({
  children,
  className,
  wordMs,
  delay,
  onRevealed,
}: {
  children: string
  className?: string

  wordMs?: number

  delay?: number

  onRevealed?: () => void
}) {
  const parts = useMemo(() => children.split(WHITESPACE), [children])
  const total = countWords(children)
  const shown = useStreamingPace(total, { wordMs, delay, onRevealed })

  let words = 0
  const visible: string[] = []
  for (const part of parts) {
    if (part.trim()) {
      if (words === shown) break
      words += 1
    }
    visible.push(part)
  }

  if (shown < total) while (visible.length && !visible.at(-1)?.trim()) visible.pop()

  return (
    <span className={className}>
      {visible.map((part, index) =>

        part === '' || WHITESPACE.test(part) ? (
          part
        ) : (

          <span key={index} className="streaming-word">
            {part}
          </span>
        ),
      )}
    </span>
  )
}
