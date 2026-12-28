import type { ReactNode } from 'react'

interface AlertProps {
  children: ReactNode
  tone?: 'danger' | 'warning' | 'success' | 'info'
  title?: string
  className?: string
}

const TONE_CLASSES: Record<string, string> = {
  danger: 'rounded-card bg-danger-tint p-3 text-sm text-danger',
  warning: 'rounded-card bg-warning-tint p-3 text-sm text-warning',
  success: 'rounded-card bg-primary-tint p-3 text-sm text-primary-dark',
  info: 'rounded-card bg-primary-tint p-3 text-sm text-primary-dark',
}

const TONE_ICONS: Record<string, ReactNode> = {
  danger: <span className="mr-2 h-4 w-4" aria-hidden="true">⚠</span>,
  warning: <span className="mr-2 h-4 w-4" aria-hidden="true">⚠</span>,
  success: <span className="mr-2 h-4 w-4" aria-hidden="true">✓</span>,
  info: <span className="mr-2 h-4 w-4" aria-hidden="true">i</span>,
}

export function Alert({
  children,
  tone = 'info',
  title,
  className,
}: AlertProps) {
  return (
    <div
      role="alert"
      className={['flex items-start gap-3', TONE_CLASSES[tone], className].filter(Boolean).join(' ')}
    >
      {TONE_ICONS[tone]}
      <div>
        {title && <p className="mb-0.5 font-semibold text-hisaab-ink">{title}</p>}
        {children}
      </div>
    </div>
  )
}
