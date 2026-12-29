import { humanize } from './format'

export type StatusTone = 'matched' | 'review' | 'fee' | 'danger' | 'neutral'

export function groupTypeLabel(type: string): string {
  switch (type) {
    case 'exact':
      return 'Exact match'
    case 'fee_adjusted':
      return 'Matched after fee'
    case 'refund':
      return 'Refund matched'
    case 'batch':
      return 'Batch settlement'
    case 'likely':
      return 'Likely match'
    case 'open':
      return 'Not matched'
    default:
      return humanize(type)
  }
}

export function groupStatusLabel(group: { status: string; type: string }): string {
  if (group.status === 'suggested') return 'Please confirm'
  if (group.status === 'rejected') return 'Not a match'
  if (group.type === 'open') return 'Needs a look'
  if (group.type === 'fee_adjusted') return 'Matched after fee'
  return 'Matched'
}

export function groupStatusTone(group: { status: string; type: string }): StatusTone {
  if (group.status === 'suggested') return 'review'
  if (group.status === 'rejected') return 'neutral'
  if (group.type === 'open') return 'review'
  return 'matched'
}

export function rowStatusLabel(status: string): string {
  switch (status) {
    case 'flagged':
      return 'Needs fixing'
    case 'skipped':
      return 'Skipped'
    case 'fixed':
      return 'Ready'
    case 'ok':
      return 'Ready'
    default:
      return humanize(status)
  }
}

export function rowStatusTone(status: string): StatusTone {
  if (status === 'flagged') return 'review'
  if (status === 'skipped') return 'neutral'
  return 'matched'
}

export function balanceChainLabel(status: string): string {
  switch (status) {
    case 'ok':
      return 'Balances add up'
    case 'mismatch':
      return 'Balance needs fixing'
    case 'unverified':
      return 'Balance not verified'
    default:
      return 'Balance not checked'
  }
}

export function channelLabel(channel: string): string {
  if (!channel) return 'Payment'
  return humanize(channel)
}

export function txnTypeLabel(type: string): string {
  switch (type) {
    case 'payment':
      return 'Payment'
    case 'refund':
      return 'Refund'
    case 'self_transfer':
      return 'Self transfer'
    default:
      return humanize(type || 'other')
  }
}

export function providerLabel(provider: string): string {
  switch (provider.toLowerCase()) {
    case 'hdfc':
      return 'HDFC Bank'
    case 'gpay':
      return 'Google Pay'
    case 'generic':
      return 'Generic'
    default:
      return humanize(provider)
  }
}

export function fileKindLabel(kind: string): string {
  if (kind === 'bank_statement') return 'Bank statement'
  if (kind === 'upi_report') return 'UPI statement'
  return humanize(kind)
}
