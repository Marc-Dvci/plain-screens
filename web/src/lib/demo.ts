import { t } from '@shared/i18n'
import type { Language, LetterKind, Recording, RecordedChunk } from '@shared/types'
import type { DeltaHandler, Transport } from './transport'

/**
 * Demo mode replays a recording with its original timing, through the same
 * delta handler the live SSE stream uses. The screens, the repair patches and
 * the answers all arrive as deltas, so the Renderer, the checker and the merge
 * run exactly as they do for a live answer.
 *
 * A recording holds the answers to a few questions. A question it does not hold
 * goes to a live model only when the visitor has added their own model key
 * (pages/Letter.tsx, `exampleLive`); without one, the demo says so instead of
 * replaying an answer to a different question.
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

/** Thrown when the demo has no recorded answer to a question and no live model to ask. */
export class DemoQuestionError extends Error {
  constructor(question: string) {
    super(`No recorded answer to: ${question}`)
    this.name = 'DemoQuestionError'
  }
}

const normalise = (question: string): string => question.trim().replace(/\s+/g, ' ').toLowerCase()

export async function loadRecording(name: string): Promise<Recording> {
  const response = await fetch(`/recordings/${name}.json`)
  if (!response.ok) throw new Error(`Recording not found: ${name}`)
  return (await response.json()) as Recording
}

/** The questions shown as taps: the recorded questions, not the "simpler, please" requests. */
export function suggestedQuestions(recording: Recording): string[] {
  return recording.asks.filter((ask) => ask.kind !== 'simpler').map((ask) => ask.question)
}

const KIND_QUESTIONS = {
  bill: 'askBill',
  appointment: 'askAppointment',
  school: 'askSchool',
  fine: 'askFine',
  other: 'askOther',
} as const

/** Two questions to tap for a letter of the reader's own, chosen by the kind of letter, in the reader's language. */
export function kindQuestions(kind: LetterKind, language: Language): string[] {
  return t(language, KIND_QUESTIONS[kind] ?? 'askOther')
    .split('|')
    .map((q) => q.trim())
    .filter(Boolean)
}

export interface DemoOptions {
  /** A live transport for what the recording does not hold: the visitor's own key on an example letter. */
  live?: Transport
  /** The screens were already written (a saved letter reopened): no screen repair is left to replay. */
  screensDone?: boolean
}

export function createDemoTransport(recording: Recording, options: DemoOptions = {}): Transport {
  const { live } = options
  /** The repairs still to replay: those of the screens, then those of the path the reader picks. */
  let repairs = options.screensDone ? [] : [...recording.repairs]
  return {
    async extract(input) {
      return live && (input.image || input.text) ? live.extract(input) : recording.extract
    },
    async screens(_request, onDelta) {
      return replay(recording.screens, onDelta)
    },
    async repair(request, onDelta) {
      const round = repairs.shift()
      if (round) return replay(round.chunks, onDelta)
      if (live) return live.repair(request, onDelta)
    },
    async ask(request, onDelta) {
      const wanted = normalise(request.question)
      const same = recording.asks.filter((ask) => normalise(ask.question) === wanted)
      // Two paths can both end on "What to do": the answer recorded on the reader's path comes first.
      const match = same.find((ask) => ask.path === request.choice?.label) ?? same[0]
      if (match) return replay(match.chunks, onDelta)
      if (live) return live.ask(request, onDelta)
      throw new DemoQuestionError(request.question)
    },
    async choose(request, onDelta) {
      const match = (recording.paths ?? []).find(({ path }) => path.label === request.path.label)
      if (match) {
        repairs = [...match.repairs]
        return replay(match.chunks, onDelta)
      }
      if (live) return live.choose(request, onDelta)
      throw new DemoQuestionError(request.path.label)
    },
  }
}
