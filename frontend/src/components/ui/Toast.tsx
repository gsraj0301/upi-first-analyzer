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

  const show = useCallback(
    (item: Omit<ToastItem, 'id'>) => {
      const next = { ...item, id: String(++id) }
      setToasts((prev) => [...prev, next])
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== next.id))
      }, item.duration ?? 5000)
    },
    []
  )

  const dismiss = useCallback(
    (id: string) => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    },
    []
  )

  const value = useMemo(
    () => ({ toasts, show, dismiss }),
    [toasts, show, dismiss]
  )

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
    danger: 'bg-danger-tint text-danger border-danger/20',
    warning: 'bg-warning-tint text-warning border-warning/20',
    success: 'bg-primary-tint text-primary-dark border-primary/20',
    info: 'bg-primary-tint text-primary-dark border-primary/20',
  }

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={[
            'pointer-events-auto flex items-start gap-3 rounded-card border p-4 shadow-lift min-w-[300px]',
            toneClasses[toast.tone],
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <div className="mt-0.5 shrink-0">{toneIcon(toast.tone)}</div>
          <div className="min-w-0">
            {toast.title && (
              <p className="mb-0.5 font-semibold text-hisaab-ink">{toast.title}</p>
            )}
            {toast.message && <p className="text-sm text-hisaab-muted">{toast.message}</p>}
          </div>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            className="ml-2 shrink-0 text-xs text-hisaab-muted hover:text-hisaab-ink"
            aria-label="Dismiss"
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
    danger: <span className="mr-2 h-4 w-4" aria-hidden="true">⚠</span>,
    warning: <span className="mr-2 h-4 w-4" aria-hidden="true">⚠</span>,
    success: <span className="mr-2 h-4 w-4" aria-hidden="true">✓</span>,
    info: <span className="mr-2 h-4 w-4" aria-hidden="true">i</span>,
  }
  return icons[tone]
}
