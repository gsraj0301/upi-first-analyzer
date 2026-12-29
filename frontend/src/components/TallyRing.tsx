import { useEffect, useState } from 'react'

export function TallyRing({
  tallied,
  total,
  size = 156,
}: {
  tallied: number
  total: number
  size?: number
}) {
  const safeTotal = Math.max(total, 0)
  const safeTallied = Math.min(Math.max(tallied, 0), safeTotal)
  const target = safeTotal > 0 ? safeTallied / safeTotal : 0
  const [progress, setProgress] = useState(target)

  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      setProgress(target)
      return
    }
    let frame = 0
    const start = performance.now()
    const duration = 800
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setProgress(target * eased)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    setProgress(0)
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target])

  const radius = 54
  const circumference = 2 * Math.PI * radius
  const dash = circumference * progress
  const shown = Math.round(safeTallied * (target > 0 ? progress / target : 1))

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      role="img"
      aria-label={`${safeTallied} of ${safeTotal} payments tallied`}
    >
      <svg
        viewBox="0 0 128 128"
        width={size}
        height={size}
        className="block h-auto w-auto -rotate-90"
      >
        <circle cx="64" cy="64" r={radius} fill="none" stroke="var(--hs-review)" strokeWidth="10" opacity="0.25" />
        <circle
          cx="64"
          cy="64"
          r={radius}
          fill="none"
          stroke="var(--hs-matched)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
        <span className="text-3xl font-semibold leading-none text-ink tnum">{shown}</span>
        <span className="mt-1 text-xs leading-tight text-ink-muted">of {safeTotal} tallied</span>
      </div>
    </div>
  )
}
