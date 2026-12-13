import { askSystemPrompt, askUserMessage } from '../../../shared/prompts'
import type { Fact } from '../../../shared/types'
import { hasModelKey, reserveCall, type Env } from '../../lib/env'
import {
  askBodySchema,
  clientIp,
  errorResponse,
  toFactKind,
  validateBody,
  withinRateLimit,
} from '../../lib/guards'
import { chatStream } from '../../lib/model'
import { sseFromDeltas } from '../../lib/sse'

/** POST /api/ask: stream new screens answering the reader's question, under the same rules. */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context
  if (!withinRateLimit(clientIp(request))) {
    return errorResponse(429, 'Too many requests. Wait a few minutes and try again.')
  }
  if (!hasModelKey(env, request)) return errorResponse(503, 'No model key configured.')
  const parsed = await validateBody(request, askBodySchema)
  if ('error' in parsed) return parsed.error
  const { question, program, language, text } = parsed.data
  const facts: Fact[] = parsed.data.facts.map((fact) => ({
    kind: toFactKind(fact.kind),
    value: fact.value,
    label: fact.label,
  }))
  const messages = [
    { role: 'system' as const, content: askSystemPrompt(language, facts, parsed.data) },
    { role: 'user' as const, content: askUserMessage(question, program, language, text) },
  ]
  if (!(await reserveCall(env)))
    return errorResponse(429, 'Model budget unavailable. Try a recorded example.')
  return sseFromDeltas(chatStream(env, messages))
}
