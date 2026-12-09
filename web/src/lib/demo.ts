import type { Recording, RecordedChunk } from '@shared/types'
import type { DeltaHandler, Transport } from './transport'

/**
 * Demo mode replays a recording with its original timing, through the same
 * delta handler the live SSE stream uses. The screens, the repair patches and
 * the answers all arrive as deltas, so the Renderer, the checker and the merge
 * run exactly as they do for a live answer.
 */

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function replay(chunks: RecordedChunk[], onDelta: DeltaHandler): Promise<void> {
  let previous = 0
  for (const chunk of chunks) {
    await delay(Math.max(0, chunk.t - previous))
    previous = chunk.t
    onDelta(chunk.delta)
  }
}

export async function loadRecording(name: string): Promise<Recording> {
  const response = await fetch(`/recordings/${name}.json`)
  if (!response.ok) throw new Error(`Recording not found: ${name}`)
  return (await response.json()) as Recording
}

export function createDemoTransport(recording: Recording): Transport {
  let repairRound = 0
  return {
    async extract() {
      return recording.extract
    },
    async screens(_request, onDelta) {
      return replay(recording.screens, onDelta)
    },
    async repair(_request, onDelta) {
      const round = recording.repairs[repairRound]
      repairRound += 1
      if (round) return replay(round.chunks, onDelta)
    },
    async ask(request, onDelta) {
      const wanted = request.question.trim().toLowerCase()
      const match =
        recording.asks.find((ask) => ask.question.trim().toLowerCase() === wanted) ??
        recording.asks[0]
      if (match) return replay(match.chunks, onDelta)
    },
  }
}
