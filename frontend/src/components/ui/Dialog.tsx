import { useCallback, useEffect, useRef, type ReactNode } from 'react'

interface DialogProps {
  open: boolean
  onClose: () => void
  title?: string
  description?: ReactNode
  children: ReactNode
  className?: string
}

export function Dialog({ open, onClose, title, description, children, className }: DialogProps) {
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    },
    [onClose],
  )

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent) => {
      if (event.target !== backdropRef.current) return
      onClose()
    },
    [onClose],
  )

  useEffect(() => {
    if (!open) return
    previouslyFocused.current = document.activeElement as HTMLElement | null
    document.body.classList.add('modal-open')
    requestAnimationFrame(() => panelRef.current?.focus())
    return () => {
      document.body.classList.remove('modal-open')
      previouslyFocused.current?.focus?.()
    }
  }, [open])

  if (!open) return null

  return (
    <div
      ref={backdropRef}
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'dialog-title' : undefined}
      aria-describedby={description ? 'dialog-description' : undefined}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={[
          'fade-in-up max-h-[90vh] w-full max-w-md overflow-y-auto rounded-sheet border border-line bg-white p-6 shadow-lift focus:outline-none',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {title && (
          <h2 id="dialog-title" className="mb-1.5 text-xl font-semibold text-ink">
            {title}
          </h2>
        )}
        {description && (
          <div id="dialog-description" className="mb-4 space-y-2 text-sm leading-relaxed text-ink-muted">
            {description}
          </div>
        )}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-end">{children}</div>
      </div>
    </div>
  )
}
