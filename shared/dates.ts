import { screenActions } from './actions'
import { t } from './i18n'
import type { Deadline, Fact, Language } from './types'

/**
 * Dates are written by code, never by the model: the program carries
 * YYYY-MM-DD and the reader sees "Tuesday 14 January" plus a relative hint.
 */

const LOCALES: Record<Language, string> = {
  en: 'en-GB',
  fr: 'fr-FR',
  es: 'es-ES',
  de: 'de-DE',
  ar: 'ar',
  uk: 'uk-UA',
  pl: 'pl-PL',
  pt: 'pt-PT',
}

/** Parse YYYY-MM-DD into a UTC date, or null when it is not a real calendar day. */
export function parseISODate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return date
}

/** "Tuesday 14 January", in the screens language. */
export function formatDate(value: string, language: Language): string {
  const date = parseISODate(value)
  if (!date) return value
  return new Intl.DateTimeFormat(LOCALES[language], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date)
}

function utcMidnight(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

/** Whole days from today until the date; negative when it has passed. */
export function daysUntil(value: string, today: Date = new Date()): number | null {
  const date = parseISODate(value)
  if (!date) return null
  return Math.round(
    (utcMidnight(date) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86_400_000,
  )
}

/** "in 12 days", "2 days late", "today": computed by code, in the language of the screens. */
export function relativeHint(
  value: string,
  language: Language,
  today: Date = new Date(),
): string | null {
  const days = daysUntil(value, today)
  if (days === null) return null
  if (days === 0) return t(language, 'today')
  if (days === 1) return t(language, 'tomorrow')
  if (days === -1) return t(language, 'yesterday')
  const n = Math.abs(days)
  return dayPhrase(language, n, days < 0)
}

/** "in 12 days" / "2 days late", with the plural forms each language needs. */
function dayPhrase(language: Language, n: number, late: boolean): string {
  switch (language) {
    case 'fr':
      return late ? `${n} jours de retard` : `dans ${n} jours`
    case 'es':
      return late ? `${n} días de retraso` : `en ${n} días`
    case 'de':
      return late ? `${n} Tage überfällig` : `in ${n} Tagen`
    case 'pt':
      return late ? `${n} dias de atraso` : `em ${n} dias`
    case 'pl':
      return late ? `${n} dni po terminie` : `za ${n} dni`
    case 'uk': {
      const mod10 = n % 10
      const mod100 = n % 100
      const word =
        mod10 === 1 && mod100 !== 11
          ? 'день'
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? 'дні'
            : 'днів'
      return late ? `${n} ${word} прострочено` : `через ${n} ${word}`
    }
    case 'ar': {
      const phrase = n === 2 ? 'يومين' : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يومًا`
      return late ? `متأخر ${phrase}` : `خلال ${phrase}`
    }
    default:
      return late ? `${n} days late` : `in ${n} days`
  }
}

export function isOverdue(value: string, today: Date = new Date()): boolean {
  const days = daysUntil(value, today)
  return days !== null && days < 0
}

/**
 * The date the home screen and the pay helper fall back on when the screens carry no @Pay or @Remind: the earliest
 * deadline still ahead (the last one when all have passed), else the first date fact.
 */
export function primaryDate(
  facts: Fact[],
  deadlines: Deadline[],
  today: Date = new Date(),
): string | null {
  const dates = deadlines
    .map((d) => d.date.trim())
    .filter((d) => parseISODate(d))
    .sort()
  const deadline = dates.find((d) => !isOverdue(d, today)) ?? dates[dates.length - 1]
  if (deadline) return deadline
  const fact = facts.find((f) => f.kind === 'date' && parseISODate(f.value))
  return fact ? fact.value.trim() : null
}

/**
 * The amount the home screen and the pay helper fall back on: the letter's only amount. A letter with several
 * (30 euros by one date, 60 euros after) gives none, so an amount is never paired with another amount's date.
 */
export function primaryAmount(facts: Fact[]): string | null {
  const amounts = [...new Set(facts.filter((f) => f.kind === 'amount').map((f) => f.value.trim()))]
  return amounts.length === 1 ? amounts[0]! : null
}

/**
 * The letter's next step, read from its screens' own actions so an amount and its date always belong together:
 * the first @Pay (amount and due date), else the first @Remind (what and when). Null when there is neither.
 */
export function nextStep(
  program: string,
):
  | { kind: 'pay'; amount: string; date: string }
  | { kind: 'remind'; title: string; date: string }
  | null {
  const actions = screenActions(program)
  const pay = actions.find((a) => a.name === 'Pay')?.params
  if (pay?.amount && pay.due && parseISODate(pay.due))
    return { kind: 'pay', amount: pay.amount, date: pay.due }
  const remind = actions.find((a) => a.name === 'Remind')?.params
  if (remind?.date && remind.title && parseISODate(remind.date))
    return { kind: 'remind', date: remind.date, title: remind.title }
  return null
}

/** A whole amount the way Easy Read writes it: "84.00 euros" becomes "84 euros"; "84.50 euros" stays. */
export function plainAmounts(text: string): string {
  return text.replace(/(\d+)[.,]00(?!\d)/g, '$1')
}
