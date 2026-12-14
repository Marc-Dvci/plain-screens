import { chooseSystemPrompt, chooseUserMessage } from '../../../shared/prompts'
import type { Fact } from '../../../shared/types'
import { reserveCall, type Env } from '../../lib/env'
import { chooseBodySchema, admit, budgetError, toFactKind, validateBody } from '../../lib/guards'
import { chatStream } from '../../lib/model'
import { sseFromDeltas } from '../../lib/sse'

/** POST /api/choose: the reader picked a path of a Decision; stream its screens as an edit of the program. */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request } = context
  const admitted = admit(context.env, request)
  if ('error' in admitted) return admitted.error
  const { env } = admitted
  const parsed = await validateBody(request, chooseBodySchema)
  if ('error' in parsed) return parsed.error
  const { path, program, text, language } = parsed.data
  const facts: Fact[] = parsed.data.facts.map((fact) => ({
    kind: toFactKind(fact.kind),
    value: fact.value,
    label: fact.label,
  }))
  const messages = [
    { role: 'system' as const, content: chooseSystemPrompt(language, facts, path, program) },
    { role: 'user' as const, content: chooseUserMessage(path, program, text, language) },
  ]
  if (!(await reserveCall(env))) return budgetError()
  return sseFromDeltas(chatStream(env, messages))
}
