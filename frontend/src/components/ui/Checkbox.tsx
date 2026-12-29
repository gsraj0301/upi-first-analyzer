import { useId } from 'react'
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
  const generatedId = useId()
  const checkboxId = id || generatedId
  return (
    <div>
      <label
        htmlFor={checkboxId}
        className={[
          'flex min-h-[44px] cursor-pointer items-start gap-3 rounded-card border bg-white p-4 transition-colors duration-150 hover:border-brand/40',
          error ? 'border-danger' : 'border-line',
          disabled ? 'cursor-not-allowed opacity-60' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <input
          id={checkboxId}
          type="checkbox"
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-line accent-brand"
        />
        <span className="text-sm leading-relaxed text-ink">{label}</span>
      </label>
      {error && <p className="mt-1.5 text-sm text-danger">{error}</p>}
      {hint && !error && <p className="mt-1.5 text-sm text-ink-muted">{hint}</p>}
    </div>
  )
}
