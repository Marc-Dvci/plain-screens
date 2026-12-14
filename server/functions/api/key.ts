import { OWN_KEY_HEADERS, type Env } from '../../lib/env'
import { admit, errorResponse } from '../../lib/guards'
import { asModelError, chatComplete, listModels } from '../../lib/model'

/**
 * POST /api/key: check a visitor's own key before a letter is sent with it. Lists the models the key can use and,
 * when a model is named, makes one short call to it. The key travels in the request headers and is kept nowhere.
 */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request } = context
  if (!request.headers.get(OWN_KEY_HEADERS.key)?.trim())
    return errorResponse(400, 'No key was sent.', 'key-refused')
  const admitted = admit(context.env, request)
  if ('error' in admitted) return admitted.error
  const { env } = admitted
  let models: string[] = []
  try {
    models = await listModels(env)
  } catch (error) {
    const failure = asModelError(error)
    if (failure.reason === 'key-refused') return errorResponse(401, failure.message, failure.reason)
    // A service without a model list can still answer; the short call below decides.
  }
  if (!request.headers.get(OWN_KEY_HEADERS.model)?.trim())
    return Response.json({ ok: false, models })
  try {
    await chatComplete(env, [{ role: 'user', content: 'Reply with the word OK.' }], {
      maxTokens: 16,
      temperature: 0,
    })
  } catch (error) {
    const failure = asModelError(error)
    return Response.json({ ok: false, models, reason: failure.reason }, { status: 200 })
  }
  return Response.json({ ok: true, models })
}
