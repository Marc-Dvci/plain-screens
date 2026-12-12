import { hasModelKey, type Env } from '../../lib/env'

/** Tells the client whether to run in demo mode (no live model key configured). */
export const onRequestGet: PagesFunction<Env> = (context) => {
  return Response.json({ demo: !hasModelKey(context.env, context.request) })
}
