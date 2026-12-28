import type { SelectHTMLAttributes } from 'react'

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: string
  error?: string
  hint?: string
  className?: string
  size?: 'sm' | 'md'
}

const SIZES: Record<string, string> = {
  sm: 'h-9 px-2.5 text-xs',
  md: 'h-11 px-3 py-2 text-sm',
}

export function Select({
  className,
  label,
  error,
  hint,
  id,
  size = 'md',
  ...props
}: SelectProps) {
  const selectId = id || `select-${Math.random().toString(36).slice(2, 9)}`
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={selectId} className="mb-1 block text-xs font-medium text-hisaab-muted">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`block w-full rounded-control border border-hisaab-border bg-surface-light px-3 ${SIZES[size]} text-ink focus:border-primary focus:ring-1 focus:ring-primary/50 focus:outline-none disabled:bg-hisaab-paper disabled:text-hisaab-muted disabled:cursor-not-allowed ${error ? 'border-danger text-danger' : ''} ${className || ''}`}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      {hint && !error && <p className="mt-1 text-xs text-hisaab-muted">{hint}</p>}
    </div>
  )
}
