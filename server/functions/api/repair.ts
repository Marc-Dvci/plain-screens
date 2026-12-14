import { repairSystemPrompt, repairUserMessage } from '../../../shared/prompts'
import type { Fact, Violation } from '../../../shared/types'
import { reserveCall, type Env } from '../../lib/env'
import { admit, budgetError, repairBodySchema, toFactKind, validateBody } from '../../lib/guards'
import { chatStream } from '../../lib/model'
import { sseFromDeltas } from '../../lib/sse'

/** POST /api/repair: edit-mode stream of only the statements that fix the violations. */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request } = context
  const admitted = admit(context.env, request)
  if ('error' in admitted) return admitted.error
  const { env } = admitted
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
  if (!(await reserveCall(env))) return budgetError()
  return sseFromDeltas(chatStream(env, messages))
}
