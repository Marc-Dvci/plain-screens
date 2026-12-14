/**
 * Why a request failed, as the server reports it. The reader sees one plain sentence per reason, with what to do
 * next (shared/i18n.ts), never the server's own words.
 */
export const ERROR_REASONS = [
  /** The photo is over 8 MB. */
  'too-big',
  /** Too many requests from this address in ten minutes. */
  'busy',
  /** The site's own model calls are used up. */
  'budget',
  /** The model's reading of the letter was not usable, twice. */
  'unreadable',
  /** No model key on the site and none from the visitor. */
  'no-key',
  /** The model service refused the key (401, 403). */
  'key-refused',
  /** The model service refused the model name or the request (400, 404, 422). */
  'model-refused',
  /** The model service's own limit or credit is reached (402, 429). */
  'provider-limit',
  /** The model service failed, timed out or stopped mid-answer. */
  'model-failed',
  /** The request did not reach the server. */
  'offline',
  /** The answer held no screen. */
  'empty',
] as const

export type ErrorReason = (typeof ERROR_REASONS)[number]

export function isErrorReason(value: unknown): value is ErrorReason {
  return typeof value === 'string' && (ERROR_REASONS as readonly string[]).includes(value)
}

/** The reason for a model service's HTTP status. */
export function providerReason(status: number): ErrorReason {
  if (status === 401 || status === 403) return 'key-refused'
  if (status === 402 || status === 429) return 'provider-limit'
  if (status === 400 || status === 404 || status === 422) return 'model-refused'
  return 'model-failed'
}
