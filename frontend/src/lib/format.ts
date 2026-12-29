export function formatInr(paise: number): string {
  const hasPaise = Math.abs(paise) % 100 !== 0
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  })}`
}

export function formatDirectionAmount(paise: number, direction: string): string {
  return `${direction === 'credit' ? 'Received' : 'Paid'} ${formatInr(paise)}`
}

function parseDate(value: string): Date | null {
  if (!value) return null
  // Date-only strings (YYYY-MM-DD) should not shift a day in local time.
  const candidate = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value
  const date = new Date(candidate)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDate(value: string | null): string {
  if (!value) return '—'
  const date = parseDate(value)
  if (!date) return value.replace('T', ' ').replace(/Z$/, ' UTC')
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDateTime(value: string | null): string {
  if (!value) return '—'
  const date = parseDate(value)
  if (!date) return value.replace('T', ' ').replace(/Z$/, ' UTC')
  const day = date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  const time = date
    .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase()
  return `${day}, ${time}`
}

export function capitalize(value: string): string {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ')
}

export function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (first) => first.toUpperCase())
}

const REASON_LABELS: Record<string, string> = {
  O01: 'Failed in the app',
  O02: 'Still pending in the app',
  O03: 'Paid from another account',
  O04: 'Duplicate payment',
  O05: 'Not a UPI payment',
  O06: 'Reference matched but amount differs',
  O07: 'Likely match outside the date window',
  O08: 'Two payments look the same',
  O09: 'Not in your bank statement',
  O10: 'Not in your UPI statement',
  O99: 'Not explained yet',
}

export function reasonLabel(code: string | null): string {
  return REASON_LABELS[code || 'O99'] || 'Not matched'
}

export function reasonDescription(code: string | null): string {
  switch (code) {
    case 'O01':
      return 'Google Pay says this payment failed, so it never reached your bank.'
    case 'O02':
      return 'Google Pay still shows this payment as pending.'
    case 'O03':
      return 'This payment left from a different linked account or card, not the bank statement you uploaded.'
    case 'O04':
      return 'This looks like the same payment appearing twice.'
    case 'O05':
      return 'This is a bank transaction outside UPI, such as NEFT, IMPS, a card payment or cash.'
    case 'O06':
      return 'The UPI reference matches, but the amount in your bank statement is different.'
    case 'O07':
      return 'A similar payment exists, but it is outside the date window you chose.'
    case 'O08':
      return 'More than one payment looks identical. We did not guess.'
    case 'O09':
      return 'This payment appears in Google Pay but not in your bank statement.'
    case 'O10':
      return 'This appears in your bank statement but not in your Google Pay statement.'
    default:
      return 'We could not explain this difference from the two statements alone.'
  }
}

const FIELD_LABELS: Record<string, string> = {
  date: 'Date',
  txn_date: 'Date',
  value_date: 'Value date',
  narration: 'Narration',
  narration_raw: 'Narration',
  withdrawal: 'Withdrawal',
  withdrawal_amt: 'Withdrawal',
  deposit: 'Deposit',
  deposit_amt: 'Deposit',
  amount: 'Amount',
  balance: 'Closing balance',
  closing_balance: 'Closing balance',
  ref: 'Reference',
  ref_id: 'Reference',
  chq_ref_no: 'Reference',
  counterparty: 'Paid to / received from',
  vpa: 'UPI ID',
  remarks: 'Remarks',
  direction: 'Direction',
  channel: 'Channel',
  linked_account_hint: 'Linked account',
  app_status: 'App status',
}

export function fieldLabel(key: string): string {
  return FIELD_LABELS[key] || humanize(key)
}
