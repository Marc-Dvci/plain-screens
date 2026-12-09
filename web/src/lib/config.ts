/** Whether the app runs in demo mode: ?demo=1, or no live model key on the server. */

export interface AppConfig {
  demo: boolean
}

let cached: Promise<AppConfig> | null = null

export function loadConfig(): Promise<AppConfig> {
  cached ??= fetchConfig()
  return cached
}

async function fetchConfig(): Promise<AppConfig> {
  if (new URLSearchParams(window.location.search).get('demo') === '1') {
    return { demo: true }
  }
  try {
    const response = await fetch('/api/config')
    if (!response.ok) return { demo: true }
    const data = (await response.json()) as { demo?: boolean }
    return { demo: Boolean(data.demo) }
  } catch {
    // No server (static hosting) or a non-JSON response: demo mode.
    return { demo: true }
  }
}

/** Test hook. */
export function resetConfig(): void {
  cached = null
}
