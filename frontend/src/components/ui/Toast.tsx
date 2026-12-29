import { createContext, useContext, useCallback, useState, useMemo, type ReactNode } from 'react'

type Tone = 'danger' | 'warning' | 'success' | 'info'

interface ToastItem {
  id: string
  title?: string
  message?: string
  tone: Tone
  duration?: number
}

interface ToastContextValue {
  toasts: ToastItem[]
  show: (item: Omit<ToastItem, 'id'>) => void
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export { ToastContext }

let id = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const show = useCallback((item: Omit<ToastItem, 'id'>) => {
    const next = { ...item, id: String(++id) }
    setToasts((prev) => [...prev, next])
    setTimeout(
      () => {
        setToasts((prev) => prev.filter((t) => t.id !== next.id))
      },
      item.duration ?? 5000,
    )
  }, [])

  const dismiss = useCallback((toastId: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== toastId))
  }, [])

  const value = useMemo(() => ({ toasts, show, dismiss }), [toasts, show, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastList />
    </ToastContext.Provider>
  )
}

function ToastList() {
  const ctx = useContext(ToastContext)
  if (!ctx) return null
  const { toasts, dismiss } = ctx

  const toneClasses: Record<Tone, string> = {
    danger: 'border-danger/25 bg-danger-soft text-danger',
    warning: 'border-review/30 bg-review-soft text-review-ink',
    success: 'border-matched/20 bg-matched-soft text-matched',
    info: 'border-fee/20 bg-fee-soft text-fee-ink',
  }

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={[
            'pointer-events-auto flex min-w-[280px] items-start gap-3 rounded-card border p-4 shadow-lift',
            toneClasses[toast.tone],
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <div className="mt-0.5 shrink-0" aria-hidden="true">
            {toneIcon(toast.tone)}
          </div>
          <div className="min-w-0 flex-1">
            {toast.title && <p className="mb-0.5 font-semibold text-ink">{toast.title}</p>}
            {toast.message && <p className="text-sm text-ink-muted">{toast.message}</p>}
          </div>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            className="ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-xs text-ink-muted hover:text-ink"
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}

function toneIcon(tone: Tone): ReactNode {
  const icons: Record<Tone, ReactNode> = {
    danger: <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-xs leading-none font-bold">!</span>,
    warning: <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-xs leading-none font-bold">!</span>,
    success: <span className="text-sm">✓</span>,
    info: <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-xs leading-none font-bold">i</span>,
  }
  return icons[tone]
}
