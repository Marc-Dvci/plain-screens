import { modelConfig, type Env } from './env'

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

interface CompletionResponse {
  choices?: { message?: { content?: string }; delta?: { content?: string } }[]
}

/** Alibaba Model Studio's switch for reasoning; other endpoints get a plain Chat Completions body. */
export function thinkingField(baseUrl: string, thinking: boolean): { enable_thinking?: boolean } {
  return /dashscope/i.test(baseUrl) ? { enable_thinking: thinking } : {}
}

function endpoint(env: Env): { url: string; key: string | undefined } {
  const config = modelConfig(env)
  return { url: `${config.baseUrl}/chat/completions`, key: config.apiKey }
}

/** Non-streaming completion; returns the message content. */
export async function chatComplete(
  env: Env,
  messages: ChatMessage[],
  options: { vision?: boolean; temperature?: number; thinking?: boolean } = {},
): Promise<string> {
  const config = modelConfig(env)
  const { url, key } = endpoint(env)
  const response = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(75000),
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({
      model: options.vision ? config.visionModel : config.model,
      messages,
      max_tokens: 4096,
      stream: false,
      temperature: options.temperature ?? 0.2,
      // Qwen-style thinking models reason at length before answering; the screens
      // must start streaming promptly, so ask for the answer directly. The vision
      // extract may think, to read every fact carefully.
      ...thinkingField(config.baseUrl, options.thinking ?? false),
    }),
  })
  if (!response.ok) {
    throw new Error(`Model request failed (${response.status})`)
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
  const { url, key } = endpoint(env)
  const response = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(75000),
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      max_tokens: 4096,
      stream: true,
      temperature: options.temperature ?? 0.2,
      ...thinkingField(config.baseUrl, false),
    }),
  })
  if (!response.ok || !response.body) {
    throw new Error(`Model request failed (${response.status})`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) throw new Error('The model stream ended early.')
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
        const delta = data.choices?.[0]?.delta?.content
        if (delta) yield delta
      } catch {
        // A partial or keep-alive line; skip it.
      }
    }
  }
}
