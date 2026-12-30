import { Link } from 'react-router-dom'
import { LogoMark } from './Icons'

const FOOTER_LINKS = [
  { to: '/privacy', label: 'Privacy notice' },
  { to: '/security', label: 'Security' },
  { to: '/terms', label: 'Terms of use' },
]

const GITHUB_ISSUES = 'https://github.com/gsraj0301/upi-first-analyzer/issues'

export default function Footer() {
  return (
    <footer className="mt-auto bg-brand-deep text-white">
      <div className="mx-auto max-w-page px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-card bg-white">
                <LogoMark className="h-6 w-6" />
              </span>
              <span className="font-display text-2xl font-bold leading-none tracking-tight text-white">
                Hisaab
              </span>
            </div>
            <p className="mt-4 font-display text-lg text-white/90">Hisaab barabar.</p>
            <p className="mt-2 text-sm leading-relaxed text-white/75">
              Your bank and UPI statements, matched — with the original line as proof. Your
              original file is never stored.
            </p>
          </div>

          <nav aria-label="Footer">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">Trust</p>
            <ul className="mt-3 flex flex-col gap-1">
              {FOOTER_LINKS.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="inline-flex min-h-[44px] items-center rounded-control text-sm text-white/85 underline-offset-4 transition-colors duration-150 hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <a
                  href={GITHUB_ISSUES}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-control text-sm text-white/85 underline-offset-4 transition-colors duration-150 hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Report an issue on GitHub
                </a>
              </li>
            </ul>
          </nav>

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">Details</p>
            <p className="mt-3 text-sm font-semibold text-white">Made by Raj G man</p>
            <p className="mt-1 text-sm text-white/75">© {new Date().getFullYear()} Hisaab</p>
            <p className="mt-3 text-xs leading-relaxed text-white/65">
              Privacy notice version 2026-12-27. Works today with HDFC bank statements and Google
              Pay reports.
            </p>
          </div>
        </div>
      </div>
    </footer>
  )
}
