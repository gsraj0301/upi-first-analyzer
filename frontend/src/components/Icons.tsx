import type { ReactNode } from 'react'

type IconProps = {
  className?: string
}

function Icon({ className = 'h-5 w-5', children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export function CheckCircleIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.4 12.3 2.5 2.5 4.7-5.3" />
    </Icon>
  )
}

export function EyeIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M2.6 12S6 5.9 12 5.9 21.4 12 21.4 12 18 18.1 12 18.1 2.6 12 2.6 12Z" />
      <circle cx="12" cy="12" r="2.7" />
    </Icon>
  )
}

export function HelpIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.7 9.3a2.4 2.4 0 1 1 3.3 2.5c-.7.3-1 .9-1 1.6v.4" />
      <path d="M12 16.9h.01" />
    </Icon>
  )
}

export function ReceiptIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M5.5 3.5h13v17l-2.2-1.5-2.1 1.5-2.2-1.5-2.1 1.5-2.2-1.5-2.2 1.5v-17Z" />
      <path d="M9 8.5h6" />
      <path d="M9 12.5h4" />
    </Icon>
  )
}

export function UploadIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M12 15.5V4.8" />
      <path d="m7.6 9.2 4.4-4.4 4.4 4.4" />
      <path d="M4.5 15.5v2.6a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.6" />
    </Icon>
  )
}

export function MergeIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M10.2 13.8a3.8 3.8 0 0 0 5.4 0l2.2-2.2a3.8 3.8 0 1 0-5.4-5.4l-1.1 1.1" />
      <path d="M13.8 10.2a3.8 3.8 0 0 0-5.4 0l-2.2 2.2a3.8 3.8 0 1 0 5.4 5.4l1.1-1.1" />
    </Icon>
  )
}

export function ChartIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M4.5 20.5h15" />
      <path d="M7.5 20.5v-6" />
      <path d="M12 20.5V7.5" />
      <path d="M16.5 20.5v-9" />
    </Icon>
  )
}

export function ShieldIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M12 3.4 5.6 5.9v5.4c0 4.1 2.7 7.3 6.4 8.9 3.7-1.6 6.4-4.8 6.4-8.9V5.9L12 3.4Z" />
      <path d="m9.3 11.7 1.9 1.9 3.5-3.9" />
    </Icon>
  )
}

export function FileOffIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M13.5 3.5H7.2a1.7 1.7 0 0 0-1.7 1.7v13.6a1.7 1.7 0 0 0 1.7 1.7h9.6a1.7 1.7 0 0 0 1.7-1.7V8.5l-5-5Z" />
      <path d="M13.5 3.5v5h5" />
      <path d="m9.8 12.6 4.4 4.4" />
      <path d="m14.2 12.6-4.4 4.4" />
    </Icon>
  )
}

export function SearchIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m15.9 15.9 4.1 4.1" />
    </Icon>
  )
}

export function MenuIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </Icon>
  )
}

export function CloseIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="m6.5 6.5 11 11" />
      <path d="m17.5 6.5-11 11" />
    </Icon>
  )
}

export function ArrowRightIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M4.5 12h15" />
      <path d="m13.5 6 6 6-6 6" />
    </Icon>
  )
}

export function FileIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M13.5 3.5H7.2a1.7 1.7 0 0 0-1.7 1.7v13.6a1.7 1.7 0 0 0 1.7 1.7h9.6a1.7 1.7 0 0 0 1.7-1.7V8.5l-5-5Z" />
      <path d="M13.5 3.5v5h5" />
    </Icon>
  )
}

export function BankIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="m3.5 9.3 8.5-5.4 8.5 5.4" />
      <path d="M5.8 10.8v6.4" />
      <path d="M10 10.8v6.4" />
      <path d="M14 10.8v6.4" />
      <path d="M18.2 10.8v6.4" />
      <path d="M3.5 20.3h17" />
    </Icon>
  )
}

export function PhoneIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <rect x="7" y="3.4" width="10" height="17.2" rx="2.2" />
      <path d="M11 17.6h2" />
    </Icon>
  )
}

export function LogoMark({ className = 'h-4 w-4', checkColor = '#FFFFFF' }: IconProps & { checkColor?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <rect x="4.2" y="6.4" width="11" height="13" rx="2" fill="currentColor" opacity="0.35" />
      <rect x="8.8" y="4.2" width="11" height="13" rx="2" fill="currentColor" opacity="0.95" />
      <path
        d="m11.6 10.6 1.9 1.9 3.6-4"
        stroke={checkColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
