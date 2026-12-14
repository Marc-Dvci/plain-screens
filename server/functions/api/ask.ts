import { askSystemPrompt, askUserMessage } from '../../../shared/prompts'
import type { Fact } from '../../../shared/types'
import { reserveCall, type Env } from '../../lib/env'
import { askBodySchema, admit, budgetError, toFactKind, validateBody } from '../../lib/guards'
import { chatStream } from '../../lib/model'
import { sseFromDeltas } from '../../lib/sse'

/** POST /api/ask: stream new screens answering the reader's question, under the same rules. */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request } = context
  const admitted = admit(context.env, request)
  if ('error' in admitted) return admitted.error
  const { env } = admitted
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
  if (!(await reserveCall(env))) return budgetError()
  return sseFromDeltas(chatStream(env, messages))
}
