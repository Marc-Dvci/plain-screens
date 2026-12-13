import { repairSystemPrompt, repairUserMessage } from '../../../shared/prompts'
import type { Fact, Violation } from '../../../shared/types'
import { hasModelKey, reserveCall, type Env } from '../../lib/env'
import {
  clientIp,
  errorResponse,
  repairBodySchema,
  toFactKind,
  validateBody,
  withinRateLimit,
} from '../../lib/guards'
import { chatStream } from '../../lib/model'
import { sseFromDeltas } from '../../lib/sse'

/** POST /api/repair: edit-mode stream of only the statements that fix the violations. */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context
  if (!withinRateLimit(clientIp(request))) {
    return errorResponse(429, 'Too many requests. Wait a few minutes and try again.')
  }
  if (!hasModelKey(env, request)) return errorResponse(503, 'No model key configured.')
  const parsed = await validateBody(request, repairBodySchema)
  if ('error' in parsed) return parsed.error
  const { program, language } = parsed.data
  const violations: Violation[] = parsed.data.violations.map((violation) => ({
    code: violation.code as Violation['code'],
    statementId: violation.statementId,
    message: violation.message,
  }))
  const facts: Fact[] = parsed.data.facts.map((fact) => ({
    kind: toFactKind(fact.kind),
    value: fact.value,
    label: fact.label,
  }))
  const messages = [
    { role: 'system' as const, content: repairSystemPrompt(language, facts, parsed.data) },
    { role: 'user' as const, content: repairUserMessage(program, violations, language) },
  ]
  if (!(await reserveCall(env)))
    return errorResponse(429, 'Model budget unavailable. Try a recorded example.')
  return sseFromDeltas(chatStream(env, messages))
}
