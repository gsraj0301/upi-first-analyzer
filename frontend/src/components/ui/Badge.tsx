import type { ReactNode } from 'react'

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'muted' | 'fee'

const TONE_CLASSES: Record<Tone, string> = {
  primary: 'bg-primary-tint text-primary-dark border-primary/20',
  success: 'bg-primary-tint text-primary-dark border-primary/20',
  warning: 'bg-warning-tint text-warning border-warning/20',
  danger: 'bg-danger-tint text-danger border-danger/20',
  muted: 'bg-hisaab-paper text-hisaab-muted border-hisaab-border',
  fee: 'bg-hisaab-fee-bg text-hisaab-fee border-hisaab-fee/30',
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
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold border',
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
