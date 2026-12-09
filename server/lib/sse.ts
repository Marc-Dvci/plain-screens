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
        // Never echo letter content; a generic message is enough for the reader.
        send({ error: error instanceof Error ? error.message : 'The model could not answer.' })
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
