export function balancedWidth(widths: readonly number[], gap: number, max: number): number {
  if (widths.length === 0) return max

  const lines = (width: number) => {
    let count = 1
    let used = 0
    for (const word of widths) {
      const next = used === 0 ? word : used + gap + word
      if (next > width && used > 0) {
        count += 1
        used = word
      } else {
        used = next
      }
    }
    return count
  }

  const target = lines(max)
  let low = Math.max(...widths)
  let high = max
  if (low >= high) return max

  while (high - low > 0.5) {
    const middle = (low + high) / 2
    if (lines(middle) > target) low = middle
    else high = middle
  }

  return Math.ceil(high) + 1
}
