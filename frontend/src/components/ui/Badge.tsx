import type { ReactNode } from 'react'

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'muted' | 'fee'

const TONE_CLASSES: Record<Tone, string> = {
  primary: 'bg-matched-soft text-matched border-matched/20',
  success: 'bg-matched-soft text-matched border-matched/20',
  warning: 'bg-review-soft text-review-ink border-review/30',
  danger: 'bg-danger-soft text-danger border-danger/20',
  muted: 'bg-paper text-ink-muted border-line',
  fee: 'bg-fee-soft text-fee-ink border-fee/20',
}

interface BadgeProps {
  children: ReactNode
  tone?: Tone
  className?: string
}

export function Badge({ children, tone = 'muted', className }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-chip border px-2.5 py-1 text-xs font-semibold',
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </span>
  )
}
