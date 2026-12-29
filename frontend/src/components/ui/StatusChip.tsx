import type { ReactNode } from 'react'
import type { StatusTone } from '../../lib/status'

const TONE_CLASSES: Record<StatusTone, string> = {
  matched: 'bg-matched-soft text-matched border-matched/20',
  review: 'bg-review-soft text-review-ink border-review/30',
  fee: 'bg-fee-soft text-fee-ink border-fee/20',
  danger: 'bg-danger-soft text-danger border-danger/20',
  neutral: 'bg-paper text-ink-muted border-line',
}

export function StatusChip({
  tone,
  icon,
  children,
  className,
}: {
  tone: StatusTone
  icon?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-semibold',
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </span>
  )
}
