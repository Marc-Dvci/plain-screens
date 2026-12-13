import { screensSystemPrompt, screensUserMessage } from '../../../shared/prompts'
import type { Fact } from '../../../shared/types'
import { hasModelKey, reserveCall, type Env } from '../../lib/env'
import {
  clientIp,
  errorResponse,
  screensBodySchema,
  toFactKind,
  validateBody,
  withinRateLimit,
} from '../../lib/guards'
import { chatStream } from '../../lib/model'
import { sseFromDeltas } from '../../lib/sse'

/** POST /api/screens: stream the Easy Read program for the letter, generated from the library rulebook. */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context
  if (!withinRateLimit(clientIp(request))) {
    return errorResponse(429, 'Too many requests. Wait a few minutes and try again.')
  }
  if (!hasModelKey(env, request)) return errorResponse(503, 'No model key configured.')
  const parsed = await validateBody(request, screensBodySchema)
  if ('error' in parsed) return parsed.error
  const { text, language } = parsed.data
  const facts: Fact[] = parsed.data.facts.map((fact) => ({
    kind: toFactKind(fact.kind),
    value: fact.value,
    label: fact.label,
  }))
  const messages = [
    { role: 'system' as const, content: screensSystemPrompt(language, facts, parsed.data) },
    { role: 'user' as const, content: screensUserMessage(text, language) },
  ]
  if (!(await reserveCall(env)))
    return errorResponse(429, 'Model budget unavailable. Try a recorded example.')
  return sseFromDeltas(chatStream(env, messages))
}
