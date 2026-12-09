/** Environment for the Pages Functions: any OpenAI-compatible Chat Completions endpoint. */
export interface Env {
  MODEL_BASE_URL?: string
  MODEL_NAME?: string
  MODEL_VISION_NAME?: string
  MODEL_API_KEY?: string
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

export function hasModelKey(env: Env): boolean {
  return Boolean(env.MODEL_API_KEY && env.MODEL_API_KEY.length > 0)
}
