import { useState } from 'react'
import { CloseIcon, LogoMark, MenuIcon } from './Icons'

type NavItem = { view: string; label: string }

type NavbarProps = {
  session: { mode: string; expires_at: string | null } | null
  currentView: string
  onNavigate: (view: string) => void
  onStartPrivate: () => void
  onLogout: () => void
}

const SESSION_LINKS: NavItem[] = [
  { view: 'upload', label: 'Upload' },
  { view: 'reconcile', label: 'Matches' },
  { view: 'dashboard', label: 'Dashboard' },
  { view: 'categories', label: 'Categories' },
  { view: 'privacy', label: 'Privacy centre' },
]

const PUBLIC_LINKS: NavItem[] = [
  { view: 'privacy-notice', label: 'Privacy' },
  { view: 'security', label: 'Security' },
  { view: 'terms', label: 'Terms' },
]

export default function Navbar({ session, currentView, onNavigate, onStartPrivate, onLogout }: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const links = session ? SESSION_LINKS : PUBLIC_LINKS

  const go = (view: string) => {
    onNavigate(view)
    setMenuOpen(false)
  }

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
      {/* Skip to content */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-control focus:px-3 focus:py-2 focus:bg-white focus:border-primary focus:text-ink"
      >
        Skip to content
      </a>

      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => go(session ? 'dashboard' : 'landing')}
          className="flex items-center gap-2 rounded-control"
          aria-label="Hisaab — home"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-control bg-primary text-white">
            <LogoMark className="h-5 w-5" checkColor="#FFFFFF" />
          </span>
          <span className="text-lg font-bold tracking-tight text-ink">Hisaab</span>
        </button>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {links.map((link) => (
            <button
              key={link.view}
              type="button"
              onClick={() => go(link.view)}
              aria-current={currentView === link.view ? 'page' : undefined}
              className={`rounded-control px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                currentView === link.view
                  ? 'bg-primary-tint text-primary-dark'
                  : 'text-muted hover:bg-primary-tint/60 hover:text-primary-dark'
              }`}
            >
              {link.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {session ? (
            <>
              <span className="hidden items-center gap-1.5 rounded-full bg-primary-tint px-2.5 py-1 text-[11px] font-semibold text-primary-dark sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                Private session
              </span>
              {session.expires_at && (
                <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-muted" aria-hidden="true" />
                  Expires {session.expires_at.replace('T', ' ').replace(/Z$/, ' UTC')}
                </span>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="rounded-control border border-border px-3 py-1.5 text-sm font-semibold text-muted transition-colors duration-150 hover:border-danger/40 hover:text-danger"
              >
                End
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStartPrivate}
              className="rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-primary-dark"
            >
              <span className="hidden sm:inline">Start private session</span>
              <span className="sm:hidden">Start</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="rounded-control p-2 text-ink transition-colors duration-150 hover:bg-primary-tint md:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <CloseIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav className="border-t border-border bg-surface px-4 pb-4 pt-2 md:hidden" aria-label="Mobile">
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.view}>
                <button
                  type="button"
                  onClick={() => go(link.view)}
                  aria-current={currentView === link.view ? 'page' : undefined}
                  className={`w-full rounded-control px-3 py-2.5 text-left text-sm font-medium transition-colors duration-150 ${
                    currentView === link.view
                      ? 'bg-primary-tint text-primary-dark'
                      : 'text-muted hover:bg-primary-tint/60'
                  }`}
                >
                  {link.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  )
}
