import type { ExtractResult } from '@shared/types'
import type { DeltaHandler, ExtractInput, Transport } from './transport'

/** The live transport: POST to the Pages Functions and read their SSE stream. */

interface SseEvent {
  delta?: string
  done?: boolean
  error?: string
}

/** Read an SSE body, calling onDelta for each chunk until the stream ends. */
async function readSSE(response: Response, onDelta: DeltaHandler): Promise<void> {
  if (!response.ok || !response.body) {
    const message = await safeError(response)
    throw new Error(message)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) throw new Error('Incomplete response')
    buffer += decoder.decode(value, { stream: true })
    let split: number
    while ((split = buffer.indexOf('\n\n')) >= 0) {
      const rawEvent = buffer.slice(0, split)
      buffer = buffer.slice(split + 2)
      const data = rawEvent
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n')
      if (!data) continue
      const event = JSON.parse(data) as SseEvent
      if (event.error) throw new Error(event.error)
      if (event.delta) onDelta(event.delta)
      if (event.done) return
    }
  }
}

async function safeError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string }
    if (data.error) return data.error
  } catch {
    // fall through to the status text
  }
  return `Request failed (${response.status})`
}

async function postJSON(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(90000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export const liveTransport: Transport = {
  async extract(input: ExtractInput): Promise<ExtractResult> {
    let response: Response
    if (input.image) {
      const form = new FormData()
      form.append('image', input.image, 'letter.jpg')
      form.append('language', input.language)
      response = await fetch('/api/extract', {
        method: 'POST',
        signal: AbortSignal.timeout(90000),
        body: form,
      })
    } else {
      response = await postJSON('/api/extract', {
        text: input.text ?? '',
        language: input.language,
      })
    }
    if (!response.ok) throw new Error(await safeError(response))
    return (await response.json()) as ExtractResult
  },

  async screens(request, onDelta) {
    return readSSE(await postJSON('/api/screens', request), onDelta)
  },

  async repair(request, onDelta) {
    return readSSE(await postJSON('/api/repair', request), onDelta)
  },

  async ask(request, onDelta) {
    return readSSE(await postJSON('/api/ask', request), onDelta)
  },

  async choose(request, onDelta) {
    return readSSE(await postJSON('/api/choose', request), onDelta)
  },
}
