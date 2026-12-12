/** The shapes shared by the browser, the server and the recording scripts. */

export const LANGUAGES = ['en', 'fr', 'es', 'de', 'ar', 'uk', 'pl', 'pt'] as const
export type Language = (typeof LANGUAGES)[number]

/** Endonyms: each language is named in itself, so the reader recognises it. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  fr: 'Français',
  es: 'Español',
  de: 'Deutsch',
  ar: 'العربية',
  uk: 'Українська',
  pl: 'Polski',
  pt: 'Português',
}

export const RTL_LANGUAGES: readonly Language[] = ['ar']

export function isRtl(language: Language): boolean {
  return RTL_LANGUAGES.includes(language)
}

export const FACT_KINDS = [
  'amount',
  'date',
  'time',
  'place',
  'phone',
  'person',
  'reference',
] as const
export type FactKind = (typeof FACT_KINDS)[number]

/** One key fact copied from the letter. `value` keeps the letter's own digits. */
export interface Fact {
  kind: FactKind
  value: string
  label: string
}

export const LETTER_KINDS = ['bill', 'appointment', 'school', 'fine', 'other'] as const
export type LetterKind = (typeof LETTER_KINDS)[number]

export interface Deadline {
  /** YYYY-MM-DD */
  date: string
  label: string
}

/** What the vision step returns, after zod validation and the digit filter. */
export interface ExtractResult {
  text: string
  language: Language
  sender: string
  kind: LetterKind
  facts: Fact[]
  deadlines: Deadline[]
}

export const VIOLATION_CODES = [
  'line-too-long',
  'one-sentence',
  'title-too-long',
  'too-many-lines',
  'missing-picture',
  'too-many-choices',
  'too-many-buttons',
  'abbreviation',
  'all-caps',
  'number-not-in-letter',
  'date-format',
  'relative-day',
] as const
export type ViolationCode = (typeof VIOLATION_CODES)[number]

export interface Violation {
  code: ViolationCode
  statementId: string
  message: string
}

/** A letter saved on the reader's device (IndexedDB). Nothing is stored on the server. */
export interface Letter {
  id: string
  createdAt: number
  sender: string
  kind: LetterKind
  language: Language
  facts: Fact[]
  deadlines: Deadline[]
  /** The letter's words as read, kept on the device so questions are answered from the letter. */
  text?: string
  /** The final OpenUI Lang program that renders the screens. */
  program: string
  /** Checklist ticks, keyed by checklist name. */
  checklist: Record<string, boolean[]>
  done: boolean
  /** Set when the letter came from an example; used to replay its recording. */
  example?: string
  choice?: 'pay' | 'appeal' | 'help'
  originalProgram?: string
  local?: boolean
}

/** One SSE delta with its arrival time in ms from the start of the stream. */
export interface RecordedChunk {
  t: number
  delta: string
}

export interface RecordedRepair {
  violations: Violation[]
  chunks: RecordedChunk[]
}

export interface RecordedAsk {
  question: string
  /** "question": a question shown as a tap; "simpler": "I do not understand this" on one screen. */
  kind?: 'question' | 'simpler'
  chunks: RecordedChunk[]
}

/** A full pipeline run saved by scripts/record.mjs and replayed in demo mode. */
export interface Recording {
  name: string
  extract: ExtractResult
  screens: RecordedChunk[]
  violations: Violation[]
  repairs: RecordedRepair[]
  asks: RecordedAsk[]
  finalProgram: string
}

export const EXAMPLE_NAMES = ['northfield', 'riverside', 'hillcrest', 'brookside'] as const
export type ExampleName = (typeof EXAMPLE_NAMES)[number]
