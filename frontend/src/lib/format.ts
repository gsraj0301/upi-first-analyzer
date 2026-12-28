export function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatDate(value: string | null): string {
  if (!value) return '—'
  return value.replace('T', ' ').replace(/Z$/, ' UTC')
}

export function capitalize(value: string): string {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ')
}

export function reasonLabel(code: string | null): string {
  const labels: Record<string, string> = {
    O01: 'Failed UPI payment',
    O02: 'Pending UPI payment',
    O03: 'Unlinked payment (different account)',
    O04: 'Duplicate/overlap',
    O05: 'Non-UPI bank transaction',
    O06: 'Reference matched but amount differs',
    O07: 'Likely match outside date window',
    O08: 'Ambiguous candidates',
    O09: 'UPI-only transaction',
    O10: 'Bank UPI transaction with no matching UPI row',
    O99: 'Unexplained remainder',
  }
  return labels[code || 'O99'] || (code || 'Open item')
}
