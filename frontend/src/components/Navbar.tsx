import { useState } from 'react'

type NavbarProps = {
  session: { mode: string; expires_at: string | null; csrf_token: string } | null
  onStartPrivate: () => void
  onLogout: () => void
  onView: (view: string) => void
  currentView: string
}

export default function Navbar({
  session,
  onStartPrivate,
  onLogout,
  onView,
  currentView,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  const navLinks = [
    { href: 'landing', label: 'Home' },
    { href: 'upload', label: 'Upload' },
    { href: 'dashboard', label: 'Dashboard' },
  ]

  const siteLinks = [
    { href: 'privacy-notice', label: 'Privacy' },
    { href: 'security', label: 'Security' },
    { href: 'terms', label: 'Terms' },
  ]

  return (
    <header className="sticky top-0 z-20 bg-hisaab-paper/95 backdrop-blur border-b border-hisaab-border">
      <div className="mx-auto max-w-3xl px-4 py-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-hisaab-teal"></span>
            <span className="font-bold text-hisaab-ink tracking-tight text-lg">
              Hisaab
            </span>
          </div>

          <nav className="hidden sm:flex items-center gap-6 text-sm font-medium">
            {navLinks.map((link) => (
              <button
                key={link.href}
                type="button"
                onClick={() => onView(link.href)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  currentView === link.href
                    ? 'bg-hisaab-teal text-white'
                    : 'text-hisaab-muted hover:text-hisaab-teal hover:bg-hisaab-teal-tint'
                }`}
              >
                {link.label}
              </button>
            ))}
            {siteLinks.map((link) => (
              <a
                key={link.href}
                href={`/${link.href}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg px-3 py-1.5 text-sm font-medium transition text-hisaab-muted hover:text-hisaab-teal hover:bg-hisaab-teal-tint"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {session ? (
              <div className="flex items-center gap-2 text-xs text-hisaab-muted">
                <span className="rounded-full bg-hisaab-teal-tint px-2 py-0.5 text-hisaab-teal text-[10px] font-semibold">
                  Private Session
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-problem hover:bg-hisaab-problem-bg"
                >
                  End session
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onStartPrivate}
                className="rounded-lg bg-hisaab-teal px-3 py-1.5 text-sm font-semibold text-white hover:bg-hisaab-teal-dark"
              >
                Start private
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(!menuOpen)
              }}
              className="sm:hidden rounded-lg p-1.5 text-hisaab-ink hover:bg-hisaab-teal-tint"
              aria-label="Menu"
              aria-expanded={menuOpen}
            >
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="mt-3 flex flex-col gap-2 sm:hidden border-t border-hisaab-border pt-3">
            {navLinks.map((link) => (
              <button
                key={link.href}
                type="button"
                onClick={() => {
                  onView(link.href)
                  setMenuOpen(false)
                }}
                className={`w-full text-left rounded-lg px-3 py-2 text-sm font-medium transition ${
                  currentView === link.href
                    ? 'bg-hisaab-teal text-white'
                    : 'text-hisaab-muted hover:text-hisaab-teal hover:bg-hisaab-teal-tint'
                }`}
              >
                {link.label}
              </button>
            ))}
            <div className="h-px bg-hisaab-border my-2"></div>
            {siteLinks.map((link) => (
              <a
                key={link.href}
                href={`/${link.href}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full text-left rounded-lg px-3 py-2 text-sm font-medium text-hisaab-muted hover:text-hisaab-teal hover:bg-hisaab-teal-tint"
              >
                {link.label}
              </a>
            ))}
            <div className="h-px bg-hisaab-border my-2"></div>
            <button
              type="button"
              onClick={() => {
                onStartPrivate()
                setMenuOpen(false)
              }}
              className="w-full text-left rounded-lg px-3 py-2 text-sm font-semibold text-white bg-hisaab-teal hover:bg-hisaab-teal-dark"
            >
              Start private session
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
