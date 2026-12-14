import { screensSystemPrompt, screensUserMessage } from '../../../shared/prompts'
import type { Fact } from '../../../shared/types'
import { reserveCall, type Env } from '../../lib/env'
import { admit, budgetError, screensBodySchema, toFactKind, validateBody } from '../../lib/guards'
import { chatStream } from '../../lib/model'
import { sseFromDeltas } from '../../lib/sse'

/** POST /api/screens: stream the Easy Read program for the letter, generated from the library rulebook. */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request } = context
  const admitted = admit(context.env, request)
  if ('error' in admitted) return admitted.error
  const { env } = admitted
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
  if (!(await reserveCall(env))) return budgetError()
  return sseFromDeltas(chatStream(env, messages))
}
