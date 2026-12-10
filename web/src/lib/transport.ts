import type { ExtractResult, Fact, Language, Violation } from '@shared/types'

/**
 * One transport interface, two implementations: live (SSE from the server) and
 * demo (replay of a recording). The pipeline and the Renderer consume deltas
 * identically, so a replayed answer goes through the same code path as a live one.
 */
export type DeltaHandler = (delta: string) => void

export interface ExtractInput {
  image?: Blob
  text?: string
  language: Language
}

export interface ScreensRequest {
  text: string
  facts: Fact[]
  language: Language
}

export interface RepairRequest {
  program: string
  violations: Violation[]
  facts: Fact[]
  language: Language
}

export interface AskRequest {
  question: string
  program: string
  /** The letter's words (kept on the device with the letter). */
  text?: string
  facts: Fact[]
  language: Language
}

export interface Transport {
  extract(input: ExtractInput): Promise<ExtractResult>
  screens(request: ScreensRequest, onDelta: DeltaHandler): Promise<void>
  repair(request: RepairRequest, onDelta: DeltaHandler): Promise<void>
  ask(request: AskRequest, onDelta: DeltaHandler): Promise<void>
}
