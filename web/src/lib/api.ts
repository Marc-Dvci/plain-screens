import { isErrorReason, type ErrorReason } from '@shared/errors'
import type { ExtractResult } from '@shared/types'
import { keyHeaders } from './ownKey'
import type { DeltaHandler, ExtractInput, Transport } from './transport'

/** The live transport: POST to the Pages Functions and read their SSE stream. */

/** A failed request, with the reason the reader is told (shared/errors.ts). */
export class ApiError extends Error {
  readonly reason: ErrorReason
  constructor(reason: ErrorReason, message: string = reason) {
    super(message)
    this.name = 'ApiError'
    this.reason = reason
  }
}

interface SseEvent {
  delta?: string
  done?: boolean
  error?: string
  reason?: string
}

/** Read an SSE body, calling onDelta for each chunk until the stream ends. */
async function readSSE(response: Response, onDelta: DeltaHandler): Promise<void> {
  if (!response.ok || !response.body) throw await failure(response)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>
    try {
      chunk = await reader.read()
    } catch {
      throw new ApiError('model-failed', 'The answer stopped on its way.')
    }
    const { done, value } = chunk
    if (done) throw new ApiError('model-failed', 'Incomplete response')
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
      if (event.error)
        throw new ApiError(isErrorReason(event.reason) ? event.reason : 'model-failed', event.error)
      if (event.delta) onDelta(event.delta)
      if (event.done) return
    }
  }
}

/** The error a failed response carries: its reason when the server gave one. */
async function failure(response: Response): Promise<ApiError> {
  let message = `Request failed (${response.status})`
  let reason: ErrorReason = response.status === 429 ? 'busy' : 'model-failed'
  try {
    const data = (await response.json()) as { error?: string; reason?: string }
    if (data.error) message = data.error
    if (isErrorReason(data.reason)) reason = data.reason
  } catch {
    // Not JSON: keep the status.
  }
  return new ApiError(reason, message)
}

/** fetch, with the visitor's key when there is one; a request that never reached the server is "offline". */
export async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      headers: { ...keyHeaders(), ...(init.headers as Record<string, string> | undefined) },
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError')
      throw new ApiError('model-failed', 'The request timed out.')
    throw new ApiError('offline', 'The request did not reach the server.')
  }
}

async function postJSON(url: string, body: unknown): Promise<Response> {
  return request(url, {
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
      response = await request('/api/extract', {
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
    if (!response.ok) throw await failure(response)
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

/** What checking a key found: whether a short call worked, the models the key can use, and why it failed. */
export interface KeyCheck {
  ok: boolean
  models: string[]
  reason?: ErrorReason
}

/** Check a key before it is saved: POST /api/key with the key's headers. */
export async function checkKey(headers: Record<string, string>): Promise<KeyCheck> {
  const response = await request('/api/key', {
    method: 'POST',
    signal: AbortSignal.timeout(45000),
    headers,
  })
  if (!response.ok) throw await failure(response)
  const data = (await response.json()) as { ok?: boolean; models?: unknown; reason?: unknown }
  return {
    ok: data.ok === true,
    models: Array.isArray(data.models) ? data.models.map(String) : [],
    ...(isErrorReason(data.reason) ? { reason: data.reason } : {}),
  }
}
