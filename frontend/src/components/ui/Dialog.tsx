import { useCallback, useEffect, useRef, type ReactNode } from 'react'

interface DialogProps {
  open: boolean
  onClose: () => void
  title?: string
  description?: string
  children: ReactNode
  className?: string
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: DialogProps) {
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') onClose()
    },
    [onClose]
  )

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent) => {
      if (event.target !== backdropRef.current) return
      onClose()
    },
    [onClose]
  )

  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  if (!open) return null

  return (
    <>
      <div
        ref={backdropRef}
        onClick={handleBackdropClick}
        onKeyDown={handleKeyDown}
        className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 backdrop-blur-sm p-4 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? 'dialog-title' : undefined}
        aria-describedby={description ? 'dialog-description' : undefined}
      >
        <div
          ref={panelRef}
          tabIndex={-1}
          className={[
            'rounded-card border border-hisaab-border bg-white shadow-lift w-full max-w-md p-6 animate-in fade-in slide-in-from-top-2 duration-200',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {title && (
            <h2 id="dialog-title" className="text-base font-bold text-hisaab-ink mb-1">
              {title}
            </h2>
          )}
          {description && (
            <p id="dialog-description" className="text-sm text-hisaab-muted mb-4">
              {description}
            </p>
          )}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:justify-end">{children}</div>
        </div>
      </div>
    </>
  )
}
