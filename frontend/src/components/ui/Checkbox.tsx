import type { ChangeEventHandler, ReactNode } from 'react'

export interface CheckboxProps {
  label?: ReactNode
  checked?: boolean
  onChange?: ChangeEventHandler<HTMLInputElement>
  error?: string
  hint?: string
  className?: string
  disabled?: boolean
  id?: string
}

export function Checkbox({
  label,
  checked,
  onChange,
  error,
  hint,
  className,
  disabled,
  id,
}: CheckboxProps) {
  const checkboxId = id || `checkbox-${Math.random().toString(36).slice(2, 9)}`
  return (
    <label
      className={['flex cursor-pointer items-start gap-3 rounded-card border p-4 transition-colors duration-150 hover:border-primary/50', error ? 'border-danger' : 'border-hisaab-border', className].filter(Boolean).join(' ')}
    >
      <input
        id={checkboxId}
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="mt-0.5 h-5 w-5 shrink-0 rounded border-hisaab-border accent-primary text-primary focus:ring-1 focus:ring-primary/50"
      />
      <div>
        {label && (
          <label
            htmlFor={checkboxId}
            className="text-sm leading-relaxed text-ink cursor-pointer"
          >
            {label}
          </label>
        )}
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
        {hint && !error && <p className="mt-1 text-xs text-hisaab-muted">{hint}</p>}
      </div>
    </label>
  )
}
