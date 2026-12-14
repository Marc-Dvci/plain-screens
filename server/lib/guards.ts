import {
  LANGUAGES,
  PATH_KINDS,
  type Fact,
  type Language,
  type LetterKind,
  type Violation,
} from '../../shared/types'
import { z } from 'zod'
import type { ErrorReason } from '../../shared/errors'
import { requestModel, type Env } from './env'

/** Request guards: zod bodies, size caps, and a simple per-IP rate limit. Never log letter content. */

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const MAX_TEXT_CHARS = 20_000

const RATE_WINDOW_MS = 10 * 60 * 1000
const RATE_LIMIT = 30
const hits = new Map<string, number[]>()

export function clientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ?? request.headers.get('X-Forwarded-For') ?? 'local'
  )
}

/** True when the request is within 30 requests / 10 minutes for this IP. */
export function withinRateLimit(ip: string): boolean {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < RATE_WINDOW_MS)
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent)
    return false
  }
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((time) => now - time >= RATE_WINDOW_MS)) hits.delete(key)
    }
  }
  return true
}

export function errorResponse(status: number, message: string, reason?: ErrorReason): Response {
  return Response.json(reason ? { error: message, reason } : { error: message }, { status })
}

/** The rate limit and the model for one request: the env to call the model with, or the response that refuses. */
export function admit(env: Env, request: Request): { env: Env } | { error: Response } {
  if (!withinRateLimit(clientIp(request)))
    return {
      error: errorResponse(429, 'Too many requests. Wait a few minutes and try again.', 'busy'),
    }
  const model = requestModel(env, request)
  if ('reason' in model)
    return {
      error:
        model.reason === 'no-key'
          ? errorResponse(503, 'No model key configured.', 'no-key')
          : errorResponse(400, 'The model key settings are not valid.', 'key-refused'),
    }
  return { env: model.env }
}

export function budgetError(): Response {
  return errorResponse(429, 'Model budget unavailable. Try a recorded example.', 'budget')
}

const factSchema = z.object({ kind: z.string(), value: z.string(), label: z.string() })
const languageSchema = z.enum(LANGUAGES)
const violationSchema = z.object({ code: z.string(), statementId: z.string(), message: z.string() })

const pathSchema = z.object({ label: z.string().min(1).max(80), kind: z.enum(PATH_KINDS) })
/** What the letter says about choosing a path, and the path the reader chose. */
const decisionSchema = {
  exclusive: z.string().max(1000).optional(),
  choice: pathSchema.optional(),
}

export const screensBodySchema = z.object({
  text: z.string().max(MAX_TEXT_CHARS),
  facts: z.array(factSchema),
  language: languageSchema,
  exclusive: decisionSchema.exclusive,
})

export const chooseBodySchema = z.object({
  path: pathSchema,
  program: z.string().max(60_000),
  text: z.string().max(MAX_TEXT_CHARS),
  facts: z.array(factSchema),
  language: languageSchema,
})

export const repairBodySchema = z.object({
  program: z.string().max(60_000),
  violations: z.array(violationSchema),
  facts: z.array(factSchema).default([]),
  language: languageSchema,
  ...decisionSchema,
})

export const askBodySchema = z.object({
  question: z.string().max(2000),
  program: z.string().max(60_000),
  /** The letter's words, so answers come from the letter and not from the screens alone. */
  text: z.string().max(MAX_TEXT_CHARS).default(''),
  facts: z.array(factSchema),
  language: languageSchema,
  ...decisionSchema,
})

export const extractJsonBodySchema = z.object({
  text: z.string().max(MAX_TEXT_CHARS),
  language: languageSchema,
})

/** Parse and validate a JSON body, or return a 400 response. */
export async function validateBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<{ data: z.infer<T> } | { error: Response }> {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return { error: errorResponse(400, 'Expected a JSON body.') }
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    return { error: errorResponse(400, 'Invalid request body.') }
  }
  return { data: parsed.data }
}

const LANGUAGE_ALIASES: Record<string, Language> = {
  english: 'en',
  french: 'fr',
  français: 'fr',
  spanish: 'es',
  español: 'es',
  german: 'de',
  deutsch: 'de',
  arabic: 'ar',
  العربية: 'ar',
  ukrainian: 'uk',
  polish: 'pl',
  portuguese: 'pt',
}

/** Coerce a model-reported language to one we ship; default English. */
export function toLanguage(value: string): Language {
  const lower = value.trim().toLowerCase()
  if ((LANGUAGES as readonly string[]).includes(lower)) return lower as Language
  return LANGUAGE_ALIASES[lower] ?? 'en'
}

const KINDS: readonly LetterKind[] = ['bill', 'appointment', 'school', 'fine', 'other']
export function toKind(value: string): LetterKind {
  const lower = value.trim().toLowerCase() as LetterKind
  return KINDS.includes(lower) ? lower : 'other'
}

const FACT_KINDS = ['amount', 'date', 'time', 'place', 'phone', 'person', 'reference'] as const
export function toFactKind(value: string): Fact['kind'] {
  const lower = value.trim().toLowerCase() as Fact['kind']
  return (FACT_KINDS as readonly string[]).includes(lower) ? lower : 'reference'
}

/** The vision model's raw answer, before normalisation and the digit filter. */
export const extractSchema = z.object({
  text: z.string(),
  language: z.string(),
  sender: z.string(),
  kind: z.string(),
  facts: z.array(factSchema).default([]),
  deadlines: z.array(z.object({ date: z.string(), label: z.string() })).default([]),
  exclusive: z.string().nullish(),
})

export type { Violation }
