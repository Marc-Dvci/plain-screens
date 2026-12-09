import type { Fact } from './types'

/**
 * Number matching between the letter, its extracted facts and the screens.
 *
 * Letters print numbers with spaces, dots and dashes ("0800 123 4567", "84.00",
 * "2026-01-14"). We normalise those separators away and compare digit sequences,
 * so the same number written two ways still matches, and an invented number
 * never passes.
 */

/** Remove the separators letters use inside numbers: spaces, dots and dashes. */
export function normalizeSeparators(value: string): string {
  return value.replace(/[\s.\-–—]/g, '')
}

/** Maximal runs of digits, after separator normalisation. */
export function digitRuns(value: string): string[] {
  return normalizeSeparators(value).match(/\d+/g) ?? []
}

/**
 * Keep only facts whose digits really appear in the letter text.
 * Facts without digits (a place, a person) carry no number to verify and stay.
 * A date is printed many ways ("14/01/2026", "14 January 2026") but extracted as
 * YYYY-MM-DD, so its day and year are checked as parts; the month may be a word.
 */
export function filterFactsByText(facts: Fact[], text: string): Fact[] {
  const haystack = normalizeSeparators(text)
  return facts.filter((fact) => {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fact.value.trim())
    if (iso) {
      const year = iso[1]!
      const day = iso[3]!
      // Letters print the day padded or not ("06" or "6"); accept either.
      const dayOk = haystack.includes(day) || haystack.includes(String(Number(day)))
      return haystack.includes(year) && dayOk
    }
    const runs = digitRuns(fact.value)
    return runs.every((run) => haystack.includes(run))
  })
}

/**
 * Every digit sequence a screen is allowed to show, because the letter's facts
 * contain it. Dates also allow their parts ("14", "1", "2026") because a line
 * may say "Tuesday 14 January"; amounts also allow the whole-unit form ("84"
 * for "84.00"); times allow the unpadded hour ("9" for "09:30").
 */
export function allowedNumbers(facts: Fact[]): Set<string> {
  const allowed = new Set<string>()
  for (const fact of facts) {
    for (const run of digitRuns(fact.value)) allowed.add(run)

    const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fact.value.trim())
    if (date) {
      const [, year, month, day] = date
      allowed.add(`${year}${month}${day}`)
      allowed.add(year!)
      allowed.add(month!)
      allowed.add(day!)
      allowed.add(String(Number(month)))
      allowed.add(String(Number(day)))
    }

    const time = /^(\d{1,2}):(\d{2})/.exec(fact.value.trim())
    if (time) {
      allowed.add(String(Number(time[1])))
      allowed.add(`${time[1]}${time[2]}`)
    }

    if (fact.kind === 'amount') {
      const amount = /(\d+)(?:[.,](\d{1,2}))?/.exec(fact.value)
      if (amount) {
        allowed.add(amount[1]!)
        if (amount[2]) allowed.add(amount[1]! + amount[2].padEnd(2, '0'))
      }
    }
  }
  return allowed
}

/** Digit runs in a piece of screen text that no fact accounts for. */
export function unexplainedNumbers(text: string, allowed: Set<string>): string[] {
  return digitRuns(text).filter((run) => !allowed.has(run))
}
