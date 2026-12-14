/** Environment for the Pages Functions: any OpenAI-compatible Chat Completions endpoint. */
export interface Env {
  MODEL_BASE_URL?: string
  MODEL_NAME?: string
  MODEL_VISION_NAME?: string
  MODEL_API_KEY?: string
  MODEL_BUDGET?: D1Database
  MODEL_CALL_LIMIT?: string
}

export const DEFAULT_BASE_URL = 'https://api.thesys.dev/v1'
export const DEFAULT_MODEL = 'google/gemini-3.6-flash-free'

export interface ModelConfig {
  baseUrl: string
  model: string
  visionModel: string
  apiKey: string | undefined
}

export function modelConfig(env: Env): ModelConfig {
  const model = env.MODEL_NAME || DEFAULT_MODEL
  return {
    baseUrl: (env.MODEL_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, ''),
    model,
    visionModel: env.MODEL_VISION_NAME || model,
    apiKey: env.MODEL_API_KEY,
  }
}

export function hasModelKey(env: Env, request: Request): boolean {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname)
  const limit = Number(env.MODEL_CALL_LIMIT)
  return Boolean(
    env.MODEL_API_KEY &&
    ((local && !env.MODEL_BUDGET && !env.MODEL_CALL_LIMIT) ||
      (env.MODEL_BUDGET && Number.isSafeInteger(limit) && limit > 0)),
  )
}

/**
 * A visitor's own model key, sent by their browser with each request. It is used for that request only: not
 * stored, not logged, and not counted against the site's own calls.
 */
export const OWN_KEY_HEADERS = {
  key: 'X-Model-Key',
  baseUrl: 'X-Model-Base-Url',
  model: 'X-Model-Name',
  visionModel: 'X-Model-Vision-Name',
} as const

const MODEL_NAME = /^[\w.:/@+-]{1,120}$/

/** An https address on a named public host, with no user, port, query or fragment. */
export function ownBaseUrl(value: string): string | null {
  if (value.length > 200) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
    if (url.search || url.hash) return null
    const host = url.hostname
    // A model service has a public name: no bare IP address and no machine on a private network.
    if (!host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[')) return null
    if (/(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|example)$/i.test(host))
      return null
    return url.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

/** The model a request runs on: the visitor's own key when the browser sends one, otherwise the site's. */
export type RequestModel = { env: Env; own: boolean } | { reason: 'no-key' | 'key-refused' }

export function requestModel(env: Env, request: Request): RequestModel {
  const key = request.headers.get(OWN_KEY_HEADERS.key)?.trim()
  if (!key) return hasModelKey(env, request) ? { env, own: false } : { reason: 'no-key' }
  const baseUrl = ownBaseUrl(
    request.headers.get(OWN_KEY_HEADERS.baseUrl)?.trim() || DEFAULT_BASE_URL,
  )
  const model = request.headers.get(OWN_KEY_HEADERS.model)?.trim() || DEFAULT_MODEL
  const visionModel = request.headers.get(OWN_KEY_HEADERS.visionModel)?.trim() || model
  if (
    !baseUrl ||
    key.length > 400 ||
    !/^[\x21-\x7e]+$/.test(key) ||
    !MODEL_NAME.test(model) ||
    !MODEL_NAME.test(visionModel)
  )
    return { reason: 'key-refused' }
  return {
    env: {
      MODEL_API_KEY: key,
      MODEL_BASE_URL: baseUrl,
      MODEL_NAME: model,
      MODEL_VISION_NAME: visionModel,
    },
    own: true,
  }
}

/**
 * One atomic reservation for every call on the site's key, including retries. No document data. A visitor's own
 * key carries no budget or limit, so its calls always pass.
 */
export async function reserveCall(env: Env): Promise<boolean> {
  if (!env.MODEL_BUDGET) return !env.MODEL_CALL_LIMIT
  const limit = Number(env.MODEL_CALL_LIMIT)
  if (!Number.isSafeInteger(limit) || limit < 1) return false
  try {
    const row = await env.MODEL_BUDGET.prepare(
      'INSERT INTO model_usage(id,used) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET used=used+1 WHERE used < ? RETURNING used',
    )
      .bind(limit)
      .first()
    return row !== null
  } catch {
    return false
  }
}
