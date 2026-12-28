import type { TextareaHTMLAttributes } from 'react'

export interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'size'> {
  label?: string
  error?: string
  hint?: string
  className?: string
  rows?: number
}

export function Textarea({
  className,
  label,
  error,
  hint,
  id,
  rows = 4,
  ...props
}: TextareaProps) {
  const textareaId = id || `textarea-${Math.random().toString(36).slice(2, 9)}`
  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={textareaId}
          className="mb-1 block text-xs font-medium text-hisaab-muted"
        >
          {label}
        </label>
      )}
      <textarea
        id={textareaId}
        rows={rows}
        className={`block w-full rounded-control border border-hisaab-border bg-surface-light px-3 py-2 text-sm text-ink focus:border-primary focus:ring-1 focus:ring-primary/50 focus:outline-none disabled:bg-hisaab-paper disabled:text-hisaab-muted disabled:cursor-not-allowed resize-none ${error ? 'border-danger text-danger' : ''} ${className || ''}`}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      {hint && !error && <p className="mt-1 text-xs text-hisaab-muted">{hint}</p>}
    </div>
  )
}
