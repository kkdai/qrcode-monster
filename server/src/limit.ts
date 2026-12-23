/** Fixed-window counter per key. */
export function createLimiter(max: number, windowMs: number, now: () => number) {
  const windows = new Map<string, { start: number; count: number }>()
  return (key: string): boolean => {
    const time = now()
    if (windows.size > 10_000) {
      for (const [other, window] of windows) if (time - window.start >= windowMs) windows.delete(other)
    }
    let window = windows.get(key)
    if (!window || time - window.start >= windowMs) {
      window = { start: time, count: 0 }
      windows.set(key, window)
    }
    window.count += 1
    return window.count <= max
  }
}
