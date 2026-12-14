import type { ErrorReason } from '@shared/errors'
import { t, type MessageKey } from '@shared/i18n'
import type { Language } from '@shared/types'
import { ApiError } from './api'

/** One plain sentence per reason, each with what to do next. */
const MESSAGE: Record<ErrorReason, MessageKey> = {
  'too-big': 'photoTooBig',
  busy: 'rateLimited',
  budget: 'errorBudget',
  unreadable: 'errorUnreadable',
  'no-key': 'errorNoKey',
  'key-refused': 'errorKeyRefused',
  'model-refused': 'errorModelRefused',
  'provider-limit': 'errorProviderLimit',
  'model-failed': 'errorModelFailed',
  offline: 'errorOffline',
  empty: 'errorEmpty',
}

export function reasonOf(error: unknown): ErrorReason | null {
  return error instanceof ApiError ? error.reason : null
}

/** What the reader is told about a failure: its reason's sentence, or the general one. */
export function errorText(language: Language, error: unknown): string {
  const reason = reasonOf(error)
  return t(language, reason ? MESSAGE[reason] : 'errorGeneric')
}

/** Reasons the visitor fixes on the Model key page, not by trying again. */
export function keyProblem(error: unknown): boolean {
  const reason = reasonOf(error)
  return reason === 'no-key' || reason === 'key-refused' || reason === 'model-refused'
}
