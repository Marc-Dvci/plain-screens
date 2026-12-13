import { parseISODate } from './dates'
import { amountSpans, type SourceSpan } from './facts'
import { MONTH_NAMES } from './months'

/**
 * What a letter asks to be paid, read from its own words: each amount with the date it must be paid by.
 *
 * Letters say this in many ways ("84 euros, pay by 8 January", "If we receive your payment by 23 December we will
 * accept 35 euros", "Due date / 8 January"). Nothing here looks for one of those sentences. A date counts as a
 * deadline when the words just before it say so ("by", "before", "due", "avant le", "bis zum"), and it belongs to
 * the nearest amount in the same sentence or block.
 */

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

/** Words that make the date after them a deadline. "after", "from" and "dated" do not. */
const DEADLINE_WORDS = [
  // English
  'by|before|until|till|no later than|not later than|due(?: on| by| date)?|deadline|payable|expires(?: on)?',
  // French, Spanish, German
  "avant|au plus tard|jusqu['’]au|échéance|date limite|antes del?|hasta|a más tardar|vencimiento|fecha límite",
  'bis|spätestens|fällig(?:keit)?|fälligkeitsdatum|zahlbar',
  // Portuguese, Polish, Ukrainian, Arabic
  'até|antes de|vencimento|data limite|przed|najpóźniej|termin(?: płatności)?|не пізніше|قبل|حتى|موعد أقصاه',
].join('|')
/**
 * Up to two small words may stand between the deadline word and the date: "by Friday", "avant le", "bis zum". The
 * Polish "do" and the Ukrainian "до" stand right before it: "do" is also an English verb.
 */
const DEADLINE = new RegExp(
  `(?<!\\p{L})(?:(?:${DEADLINE_WORDS})(?:\\s*\\([^)\\n]*\\))?[\\s:]*(?:\\p{L}+,?\\s+){0,2}|(?:do(?: dnia)?|до)\\s+)$`,
  'iu',
)
/** "after 8 January", "our letter dated 8 January": the date starts something or names a letter. */
const NOT_A_DEADLINE =
  /(?<!\p{L})(?:after|from|since|dated|après|nach|vom|después|depois|po|після|بعد)\s+(?:\p{L}+\s+)?$/iu
const NEGATED =
  /(?<!\p{L})(?:do not|don['’]t|not|ne|nicht|no|não|nie|не|لا)\s+(?:\p{L}+\s+)?(?:pay|payez|zahlen|pague|płać|платіть|تدفع)\s*$/iu

/** The dates a text gives as deadlines. */
export function printedDeadlines(text: string): PrintedDate[] {
  return printedDates(text).filter(({ start }) => {
    const before = text.slice(Math.max(0, start - 60), start)
    const match = DEADLINE.exec(before)
    if (!match) return false
    return !NOT_A_DEADLINE.test(before) && !NEGATED.test(before.slice(0, match.index))
  })
}

export interface Offer extends SourceSpan {
  /** Currency and minor units, as `money` writes them: "EUR:3000". */
  amount: string
  date: string
}

/** A sentence end or a blank line between an amount and a date: they are two statements. */
const BREAK = /[.!?](?=\s)|\n\s*\n/
const REACH = 160

/** Words around an amount that ask for it. A letter that only mentions an amount and a date asks for nothing. */
const ASKED =
  /pay|paid|owe|due|fee|charge|bill|invoice|penalty|fine|cost|price|arrears|paiement|payer|payez|règl|régl|montant dû|facture|frais|amende|échéance|zahl|überweis|rechnung|fällig|gebühr|kosten|pag[aoue]|importe|factura|multa|vencimi|venciment|fatura|taxa|płat|zapłac|opłat|należ|faktur|mandat|оплат|сплат|платі|рахун|штраф|دفع|سداد|فاتورة|غرامة|رسوم|المستحق/iu
/** Money that goes to the reader: an offer, a refund, a benefit. */
const INCOMING =
  /(?:pay|paid|refund\p{L}*|send|owe|offer|credit)\s+(?:to\s+)?you(?!\p{L})|your refund|vous (?:verser|rembours)\p{L}*|remboursement|erstatt|gutschrift|auszahl|reembols|le abonar|zwrot|zwróci|повернен|استرداد/iu

/** The amounts a letter asks for, each with its own deadline. */
export function printedOffers(text: string): Offer[] {
  const amounts = amountSpans(text)
  const dates = printedDates(text)
  const deadlines = printedDeadlines(text)
  const joined = (a: SourceSpan, b: SourceSpan): boolean => {
    const [first, second] = a.start < b.start ? [a, b] : [b, a]
    if (second.start - first.end > REACH || second.start < first.end) return false
    if (BREAK.test(text.slice(first.end, second.start))) return false
    return ![...amounts, ...dates].some((x) => x.start >= first.end && x.end <= second.start)
  }
  // A date may have an amount on each side. The date that has only one claims it first, so
  // "70 euros by 6 January or 35 euros by 23 December" gives each date its own amount.
  const open = deadlines.map((date) => ({ date, near: amounts.filter((a) => joined(a, date)) }))
  const offers: Offer[] = []
  const claimed = new Set<SourceSpan>()
  while (open.length > 0) {
    open.sort((a, b) => a.near.length - b.near.length)
    const { date, near } = open.shift()!
    const free = near.filter((a) => !claimed.has(a))
    const pick = free.sort((a, b) => gap(a, date) - gap(b, date))[0]
    if (!pick) continue
    claimed.add(pick)
    for (const other of open)
      if (other.near.length > 1) other.near = other.near.filter((a) => a !== pick)
    offers.push({
      amount: pick.amount,
      date: date.date,
      start: Math.min(pick.start, date.start),
      end: Math.max(pick.end, date.end),
    })
  }
  const asked = (span: SourceSpan): boolean => {
    const around = text.slice(
      Math.max(text.lastIndexOf('\n', span.start - 1) + 1, span.start - 120),
      Math.min(text.length, span.end + 60),
    )
    return ASKED.test(around) && !INCOMING.test(around)
  }
  // A letter that asks for one amount and gives one deadline may say them in two sentences.
  const only = new Set(amounts.map((a) => a.amount))
  const days = new Set(deadlines.map((d) => d.date))
  if (offers.length === 0 && only.size === 1 && days.size === 1) {
    const [a, d] = [amounts[0]!, deadlines[0]!]
    offers.push({
      amount: a.amount,
      date: d.date,
      start: Math.min(a.start, d.start),
      end: Math.max(a.end, d.end),
    })
  }
  return offers.filter(asked)
}

function gap(a: SourceSpan, b: SourceSpan): number {
  return Math.max(a.start, b.start) - Math.min(a.end, b.end)
}
