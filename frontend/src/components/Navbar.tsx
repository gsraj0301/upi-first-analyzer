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
    <header className="sticky top-0 z-20 border-b border-hisaab-border bg-hisaab-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => go(session ? 'dashboard' : 'landing')}
          className="flex items-center gap-2 rounded-control"
          aria-label="Hisaab — home"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-control bg-hisaab-teal text-white">
            <LogoMark className="h-5 w-5" checkColor="#115E59" />
          </span>
          <span className="text-lg font-bold tracking-tight text-hisaab-ink">Hisaab</span>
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
                  ? 'bg-hisaab-teal-tint text-hisaab-teal-dark'
                  : 'text-hisaab-muted hover:bg-hisaab-teal-tint/60 hover:text-hisaab-teal-dark'
              }`}
            >
              {link.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {session ? (
            <>
              <span className="hidden items-center gap-1.5 rounded-full bg-hisaab-teal-tint px-2.5 py-1 text-[11px] font-semibold text-hisaab-teal-dark sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-hisaab-teal" aria-hidden="true" />
                Private session
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-control border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-muted transition-colors duration-150 hover:border-hisaab-problem/40 hover:text-hisaab-problem"
              >
                End
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStartPrivate}
              className="rounded-control bg-hisaab-teal px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-hisaab-teal-dark"
            >
              <span className="hidden sm:inline">Start private session</span>
              <span className="sm:hidden">Start</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="rounded-control p-2 text-hisaab-ink transition-colors duration-150 hover:bg-hisaab-teal-tint md:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <CloseIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav className="border-t border-hisaab-border bg-hisaab-paper px-4 pb-4 pt-2 md:hidden" aria-label="Mobile">
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.view}>
                <button
                  type="button"
                  onClick={() => go(link.view)}
                  aria-current={currentView === link.view ? 'page' : undefined}
                  className={`w-full rounded-control px-3 py-2.5 text-left text-sm font-medium transition-colors duration-150 ${
                    currentView === link.view
                      ? 'bg-hisaab-teal-tint text-hisaab-teal-dark'
                      : 'text-hisaab-muted hover:bg-hisaab-teal-tint/60'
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
