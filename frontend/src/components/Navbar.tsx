import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CloseIcon, LogoMark, MenuIcon } from './Icons'
import { formatDateTime } from '../lib/format'

type NavItem = { to: string; label: string; also?: string[] }

type NavbarProps = {
  session: { mode: string; expires_at: string | null } | null
  onStartPrivate: () => void
  onLogout: () => void
}

const SESSION_LINKS: NavItem[] = [
  { to: '/upload', label: 'Upload', also: ['/preview'] },
  { to: '/reconcile', label: 'Matches' },
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/categories', label: 'Categories' },
  { to: '/privacy-centre', label: 'Privacy centre' },
]

const PUBLIC_LINKS: NavItem[] = [
  { to: '/privacy', label: 'Privacy' },
  { to: '/security', label: 'Security' },
  { to: '/terms', label: 'Terms' },
]

function isActive(pathname: string, item: NavItem): boolean {
  if (pathname === item.to || pathname.startsWith(`${item.to}/`)) return true
  return (item.also || []).some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

export default function Navbar({ session, onStartPrivate, onLogout }: NavbarProps) {
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const links = session ? SESSION_LINKS : PUBLIC_LINKS

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-control focus:border focus:border-brand focus:bg-white focus:px-3 focus:text-ink"
      >
        Skip to content
      </a>

      <div className="mx-auto flex max-w-page items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          to={session ? '/dashboard' : '/'}
          className="flex min-h-[44px] items-center gap-2.5 rounded-control"
          aria-label="Hisaab — home"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-card border border-line bg-white">
            <LogoMark className="h-6 w-6" />
          </span>
          <span className="font-display text-[1.4rem] font-bold leading-none tracking-tight text-brand-deep">
            Hisaab
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {links.map((link) => {
            const active = isActive(location.pathname, link)
            return (
              <Link
                key={link.to}
                to={link.to}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center rounded-control px-3 text-sm font-medium transition-colors duration-150 ${
                  active
                    ? 'bg-brand-soft text-brand-deep'
                    : 'text-ink-muted hover:bg-brand-soft/60 hover:text-brand-deep'
                }`}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>

        <div className="flex items-center gap-2">
          {session ? (
            <>
              <span className="hidden items-center gap-1.5 rounded-full border border-matched/20 bg-matched-soft px-2.5 py-1 text-xs font-semibold text-matched sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-matched" aria-hidden="true" />
                {session.mode === 'account' ? 'Account session' : 'Private session'}
              </span>
              {session.expires_at && (
                <span
                  className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink-muted lg:inline-flex"
                  title={`Session expires ${formatDateTime(session.expires_at)}`}
                >
                  Ends {formatDateTime(session.expires_at)}
                </span>
              )}
              <button
                type="button"
                onClick={onLogout}
                aria-label={session.mode === 'account' ? 'Sign out' : 'End session'}
                className="inline-flex min-h-[44px] items-center rounded-control border border-line bg-white px-3 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:border-danger/40 hover:text-danger"
              >
                <span className="hidden sm:inline">
                  {session.mode === 'account' ? 'Sign out' : 'End session'}
                </span>
                <span className="sm:hidden">End</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStartPrivate}
              className="inline-flex min-h-[44px] items-center rounded-control bg-brand px-4 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-brand-deep"
            >
              <span className="hidden sm:inline">Check my statements</span>
              <span className="sm:hidden">Start</span>
              <span className="sr-only"> private session</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="-mr-1 flex h-11 w-11 items-center justify-center rounded-control text-ink transition-colors duration-150 hover:bg-brand-soft md:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <CloseIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav className="border-t border-line bg-paper px-4 pb-4 pt-2 md:hidden" aria-label="Mobile">
          <ul className="flex flex-col gap-1">
            {links.map((link) => {
              const active = isActive(location.pathname, link)
              return (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-[44px] w-full items-center rounded-control px-3 text-left text-sm font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-brand-soft text-brand-deep'
                        : 'text-ink-muted hover:bg-brand-soft/60 hover:text-brand-deep'
                    }`}
                  >
                    {link.label}
                  </Link>
                </li>
              )
            })}
          </ul>
          {session && session.expires_at && (
            <p className="mt-2 px-3 text-xs text-ink-muted">
              Session ends {formatDateTime(session.expires_at)}
            </p>
          )}
        </nav>
      )}
    </header>
  )
}
