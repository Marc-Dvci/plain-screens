import { asModelError } from './model'

/** Turn an async generator of text deltas into the SSE stream the client reads. */

export function sseFromDeltas(deltas: AsyncGenerator<string>): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: Record<string, unknown>): void => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
      }
      try {
        for await (const delta of deltas) {
          if (delta) send({ delta })
        }
        send({ done: true })
      } catch (error) {
        // Never echo letter content: the reason picks the reader's sentence, the message is the status only.
        const failure = asModelError(error)
        send({ error: failure.message, reason: failure.reason })
      } finally {
        controller.close()
      }
    },
  })
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
