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

/** One atomic reservation for every provider call, including retries. No document data. */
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
