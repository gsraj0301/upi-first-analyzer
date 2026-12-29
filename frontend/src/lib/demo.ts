const DEMO_STORAGE_KEY = 'hisaab_sample_loaded'

export function markDemoLoaded(): void {
  try {
    sessionStorage.setItem(DEMO_STORAGE_KEY, '1')
  } catch {
    // Storage can be unavailable; the route state still labels the immediate result.
  }
}

export function clearDemoLoaded(): void {
  try {
    sessionStorage.removeItem(DEMO_STORAGE_KEY)
  } catch {
    // Ignore unavailable storage.
  }
}

export function isDemoLoaded(): boolean {
  try {
    return sessionStorage.getItem(DEMO_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}
