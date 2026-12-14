import { providerReason, type ErrorReason } from '../../shared/errors'
import { modelConfig, reserveCall, type Env } from './env'

/**
 * A minimal OpenAI-compatible Chat Completions client: one non-streaming call
 * (the vision extract) and one streaming call (the screens, repair and ask).
 * Works with OpenUI Gateway, Alibaba Model Studio, or any compatible endpoint.
 */

export type ContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | ContentPart[]
}

/** A model call that failed, with the reason the reader is told. */
export class ModelError extends Error {
  readonly reason: ErrorReason
  constructor(reason: ErrorReason, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.reason = reason
  }
}

/** Map a failed fetch (a timeout, a dropped connection) to a ModelError; keep one that already is. */
export function asModelError(error: unknown): ModelError {
  if (error instanceof ModelError) return error
  return new ModelError('model-failed', 'The model did not answer.', { cause: error })
}

interface CompletionResponse {
  choices?: {
    message?: { content?: string }
    delta?: { content?: string }
    finish_reason?: string | null
  }[]
}

/** Alibaba Model Studio's switch for reasoning; other endpoints get a plain Chat Completions body. */
export function thinkingField(baseUrl: string, thinking: boolean): { enable_thinking?: boolean } {
  return /dashscope/i.test(baseUrl) ? { enable_thinking: thinking } : {}
}

interface CompletionRequest {
  model: string
  messages: ChatMessage[]
  stream: boolean
  temperature: number
  maxTokens: number
  thinking: boolean
}

/**
 * POST one Chat Completions request. Reasoning models on some services refuse `max_tokens` and a set
 * temperature: when the service names either in a 400, the request is sent once more in the form those models take.
 */
async function post(env: Env, request: CompletionRequest): Promise<Response> {
  const config = modelConfig(env)
  const send = (plain: boolean): Promise<Response> =>
    fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(75000),
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: request.model,
        messages: request.messages,
        stream: request.stream,
        ...(plain
          ? { max_completion_tokens: request.maxTokens }
          : { max_tokens: request.maxTokens, temperature: request.temperature }),
        ...thinkingField(config.baseUrl, request.thinking),
      }),
    })
  const response = await send(false)
  if (response.status === 400) {
    const detail = await response
      .clone()
      .text()
      .catch(() => '')
    // The second try is a call of its own, so it takes its own place in the site's budget.
    if (/max_tokens|temperature/.test(detail) && (await reserveCall(env))) return send(true)
  }
  return response
}

/** Non-streaming completion; returns the message content. */
export async function chatComplete(
  env: Env,
  messages: ChatMessage[],
  options: { vision?: boolean; temperature?: number; thinking?: boolean; maxTokens?: number } = {},
): Promise<string> {
  const config = modelConfig(env)
  const response = await post(env, {
    model: options.vision ? config.visionModel : config.model,
    messages,
    stream: false,
    temperature: options.temperature ?? 0.2,
    maxTokens: options.maxTokens ?? 4096,
    // Qwen-style thinking models reason at length before answering; the screens
    // must start streaming promptly, so ask for the answer directly. The vision
    // extract may think, to read every fact carefully.
    thinking: options.thinking ?? false,
  })
  if (!response.ok) {
    throw new ModelError(
      providerReason(response.status),
      `Model request failed (${response.status})`,
    )
  }
  const data = (await response.json()) as CompletionResponse
  return data.choices?.[0]?.message?.content ?? ''
}

/** Streaming completion; yields content deltas as they arrive. */
export async function* chatStream(
  env: Env,
  messages: ChatMessage[],
  options: { temperature?: number } = {},
): AsyncGenerator<string> {
  const config = modelConfig(env)
  const response = await post(env, {
    model: config.model,
    messages,
    stream: true,
    temperature: options.temperature ?? 0.2,
    maxTokens: 4096,
    thinking: false,
  })
  if (!response.ok || !response.body) {
    throw new ModelError(
      providerReason(response.status),
      `Model request failed (${response.status})`,
    )
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  // Some services close the stream after the last choice ends, without a closing [DONE] line.
  let finished = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      if (finished) return
      throw new ModelError('model-failed', 'The model stream ended early.')
    }
    buffer += decoder.decode(value, { stream: true })
    let split: number
    while ((split = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, split).trim()
      buffer = buffer.slice(split + 1)
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') return
      try {
        const data = JSON.parse(payload) as CompletionResponse
        const choice = data.choices?.[0]
        if (choice?.finish_reason) finished = true
        const delta = choice?.delta?.content
        if (delta) yield delta
      } catch {
        // A partial or keep-alive line; skip it.
      }
    }
  }
}

/** The model names a key can use, from the service's model list; empty when the service has no list. */
export async function listModels(env: Env): Promise<string[]> {
  const config = modelConfig(env)
  const response = await fetch(`${config.baseUrl}/models`, {
    signal: AbortSignal.timeout(15000),
    headers: config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {},
  })
  if (response.status === 401 || response.status === 403)
    throw new ModelError('key-refused', `Model list refused (${response.status})`)
  if (!response.ok) return []
  const data = (await response.json().catch(() => ({}))) as { data?: { id?: unknown }[] }
  return (data.data ?? [])
    .map((model) => (typeof model.id === 'string' ? model.id.replace(/^models\//, '') : ''))
    .filter(
      (id) =>
        id &&
        !/embed|tts|whisper|dall-e|moderation|transcri|realtime|audio|imagen|veo|rerank|speech/i.test(
          id,
        ),
    )
    .sort()
    .slice(0, 400)
}
