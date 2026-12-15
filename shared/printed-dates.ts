import { parseISODate } from './dates'
import type { SourceSpan } from './facts'
import { MONTH_NAMES } from './months'

/** The dates a letter prints in full: "8 January 2027", "08/01/2027", "8 de enero de 2027". */

const MONTHS = MONTH_NAMES.map((names, index) => ({ index, names: names.join('|') }))
const ANY_MONTH = MONTH_NAMES.flat()
  .sort((a, b) => b.length - a.length)
  .join('|')
const PRINTED_DATE = new RegExp(
  [
    '(?<iso>\\d{4}-\\d{2}-\\d{2})',
    '(?<d1>\\d{1,2})[/.-](?<m1>\\d{1,2})[/.-](?<y1>\\d{4})',
    `(?<d2>\\d{1,2})(?:st|nd|rd|th|er|\\.)?\\s+(?:de\\s+)?(?<m2>${ANY_MONTH})\\.?,?\\s+(?:de\\s+)?(?<y2>\\d{4})`,
    `(?<m3>${ANY_MONTH})\\s+(?<d3>\\d{1,2})(?:st|nd|rd|th)?,?\\s+(?<y3>\\d{4})`,
  ]
    .map((form) => `(?:${form})`)
    .join('|'),
  'giu',
)

export interface PrintedDate extends SourceSpan {
  date: string
}

/** Every full date a text prints, as YYYY-MM-DD, in the languages the app reads. */
export function printedDates(text: string): PrintedDate[] {
  const found: PrintedDate[] = []
  for (const match of text.matchAll(PRINTED_DATE)) {
    const g = match.groups!
    const start = match.index!
    if (/\d$/.test(text.slice(0, start)) || /^\d/.test(text.slice(start + match[0].length)))
      continue
    const name = (g.m2 ?? g.m3)?.toLowerCase()
    const month =
      g.m1 ?? (name && String(MONTHS.findIndex((m) => m.names.split('|').includes(name)) + 1))
    const day = g.d1 ?? g.d2 ?? g.d3
    const year = g.y1 ?? g.y2 ?? g.y3
    const date =
      g.iso ?? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    if (parseISODate(date)) found.push({ date, start, end: start + match[0].length })
  }
  return found
}
