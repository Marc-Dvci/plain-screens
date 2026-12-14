import { loadOwnKey } from './ownKey'

/**
 * Whether the app runs in demo mode: ?demo=1, or no model key on the server and none of the visitor's own.
 * `ownKey` says the visitor's key is the one in use.
 */

export interface AppConfig {
  demo: boolean
  ownKey: boolean
}

let cached: Promise<AppConfig> | null = null

export function loadConfig(): Promise<AppConfig> {
  cached ??= fetchConfig()
  return cached
}

async function fetchConfig(): Promise<AppConfig> {
  if (new URLSearchParams(window.location.search).get('demo') === '1') {
    return { demo: true, ownKey: false }
  }
  if (loadOwnKey()) return { demo: false, ownKey: true }
  try {
    const response = await fetch('/api/config')
    if (!response.ok) return { demo: true, ownKey: false }
    const data = (await response.json()) as { demo?: boolean }
    return { demo: Boolean(data.demo), ownKey: false }
  } catch {
    // No server (static hosting) or a non-JSON response: demo mode.
    return { demo: true, ownKey: false }
  }
}

/** Read the mode again: after a key is saved or forgotten, and in tests. */
export function resetConfig(): void {
  cached = null
}
