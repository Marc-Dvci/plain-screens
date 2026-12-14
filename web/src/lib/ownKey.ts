/**
 * A visitor's own model key. It stays in this browser: in the tab's session storage, or on the device when the
 * visitor asks for that. Each live request carries it in headers to this site's server, which passes it to the
 * model service and keeps nothing (server/lib/env.ts, `requestModel`).
 */

export interface OwnKey {
  service: ServiceId
  baseUrl: string
  model: string
  key: string
}

export type ServiceId = 'openui' | 'openai' | 'gemini' | 'openrouter' | 'alibaba' | 'other'

export interface Service {
  id: ServiceId
  name: string
  baseUrl: string
  /** A model known to work with the app; empty when the visitor picks one from the service's list. */
  model: string
  /** Where to make a key. */
  keyPage?: string
}

/** OpenUI Gateway first: the app's default model runs there, on the free plan. */
export const SERVICES: readonly Service[] = [
  {
    id: 'openui',
    name: 'OpenUI Gateway',
    baseUrl: 'https://api.thesys.dev/v1',
    model: 'google/gemini-3.6-flash-free',
    keyPage: 'https://console.thesys.dev/keys',
  },
  {
    id: 'alibaba',
    name: 'Alibaba Model Studio',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    model: 'qwen3.8-flash',
    keyPage: 'https://modelstudio.console.alibabacloud.com/',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: '',
    keyPage: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: '',
    keyPage: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: '',
    keyPage: 'https://openrouter.ai/settings/keys',
  },
  { id: 'other', name: 'Other (OpenAI-compatible)', baseUrl: '', model: '' },
]

export function service(id: string): Service {
  return SERVICES.find((s) => s.id === id) ?? SERVICES[0]!
}

const STORE = 'ps-own-key'

function parse(raw: string | null): OwnKey | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<OwnKey>
    if (typeof value.key !== 'string' || !value.key) return null
    return {
      service: service(String(value.service)).id,
      baseUrl: String(value.baseUrl ?? ''),
      model: String(value.model ?? ''),
      key: value.key,
    }
  } catch {
    return null
  }
}

/** The saved key, from this device or else from this tab. */
export function loadOwnKey(): OwnKey | null {
  try {
    return parse(localStorage.getItem(STORE)) ?? parse(sessionStorage.getItem(STORE))
  } catch {
    return null
  }
}

/** True when the saved key is kept on the device, not only in this tab. */
export function ownKeyRemembered(): boolean {
  try {
    return localStorage.getItem(STORE) !== null
  } catch {
    return false
  }
}

export function saveOwnKey(value: OwnKey, remember: boolean): void {
  forgetOwnKey()
  const raw = JSON.stringify(value)
  if (remember) localStorage.setItem(STORE, raw)
  else sessionStorage.setItem(STORE, raw)
}

export function forgetOwnKey(): void {
  try {
    localStorage.removeItem(STORE)
    sessionStorage.removeItem(STORE)
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** The headers that carry a key to the server for one request; none when there is no key. */
export function keyHeaders(value: OwnKey | null = loadOwnKey()): Record<string, string> {
  if (!value) return {}
  return {
    'X-Model-Key': value.key,
    'X-Model-Base-Url': value.baseUrl,
    'X-Model-Name': value.model,
    'X-Model-Vision-Name': value.model,
  }
}
