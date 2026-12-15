import { parseISODate } from './dates'
import { wordNumbers, type SourceSpan } from './facts'
import { printedDeadlines } from './offers'
import { printedDates } from './printed-dates'

/**
 * The last day of a period the letter gives without its date: "within 28 days of the date of issue" of a notice
 * issued on 10 December ends on 7 January. A reader who finds reading hard should not have to count it.
 *
 * A day is counted only when the letter says where the period starts, prints that date once, and speaks of something
 * the reader does. A period from receipt, in working days, or with no starting point stays as the letter prints it.
 */
/** `start` and `end` hold the sentence that gives the period. */
export interface PeriodEnd extends SourceSpan {
  /** The last day, as YYYY-MM-DD. */
  date: string
  /** The day the period is counted from. */
  from: string
  /** That sentence, on one line. */
  sentence: string
}

type Unit = 'day' | 'week' | 'month'

const LETTER = {
  en: '(?:letter|notice|bill|invoice|decision|fine|ticket|penalty charge notice)',
  fr: '(?:lettre|courrier|avis|facture|décision|amende)',
  es: '(?:carta|notificación|aviso|factura|multa|decisión)',
  de: '(?:briefs?|schreibens?|bescheids?|bescheides|rechnung|mitteilung)',
  pt: '(?:carta|aviso|fatura|notificação|decisão|multa)',
}

/** What the period counts from: the date the letter was written or issued, in the words letters use for it. */
const ORIGIN = [
  `(?:the )?(?:date of issue|issue date|date (?:of|on|at the top of) (?:this|the|our) ${LETTER.en}|date (?:this|the) ${LETTER.en} was (?:issued|sent|written))`,
  `(?:la )?date (?:d['’]émission|d['’]envoi|(?:de|du|de la) (?:présente?|cette?|la|l['’]|ce)? ?${LETTER.fr}|figurant sur (?:ce|cette|la) ${LETTER.fr})`,
  `(?:la )?fecha de (?:emisión|(?:esta|este|la|el) ${LETTER.es})`,
  `(?:dem )?(?:ausstellungsdatum|rechnungsdatum|datum (?:dieses|dieser|des|der) ${LETTER.de})`,
  `(?:a )?data (?:de emissão|d(?:esta|este|a|o) ${LETTER.pt})`,
].join('|')

/** "28 days of", "28 jours à compter de", "28 Tagen ab". "beginning with" counts the first day too. */
const PERIOD = new RegExp(
  [
    '(?<![\\p{L}\\d.,-])(?<n>\\d{1,3}|\\p{L}+(?:-\\p{L}+)?)\\s+',
    '(?:(?:calendar\\s+)?(?<day>days?|jours?|días?|tag(?:en?)?|dias?)|(?<week>weeks?|semaines?|semanas?|wochen?)|(?<month>months?|mois|mes(?:es)?|monat(?:en?)?|mês))',
    '(?:\\s+(?:calendaires|naturales|corridos))?\\s*',
    '(?:(?<inclusive>beginning (?:with|on)|starting (?:with|on))|of|from|after|following|à compter d[eu]|à partir d[eu]|après|suivant|desde|a partir de|a contar de(?:sde)?|ab|nach|a contar d[ae]|após)\\s*',
    `(?:${ORIGIN})(?!\\p{L})`,
  ].join(''),
  'giu',
)

/** A label that names the date after it as the letter's own. */
const ISSUED =
  /(?<!\p{L})(?:date of issue|issue date|issued(?: on)?|date of (?:this )?(?:letter|notice|bill|invoice)|(?:letter|notice|bill|invoice) date|date d['’]émission|date de (?:la |cette )?(?:lettre|facture|décision)|date (?:du|de ce) courrier|fecha de emisión|fecha de (?:la |esta )?(?:carta|factura)|ausstellungsdatum|rechnungsdatum|data de emissão|data da (?:carta|fatura))[\s:]*$/iu
/** A line that starts with "Date", or a place and "le": "Date: 7 December 2026", "Lille, le 7 décembre 2026". */
const DATED =
  /(?:^|\n)[ \t]*(?:(?:date|fecha|datum|data)[ \t]*:[ \t]*|[\p{L}' -]+,[ \t]*(?:le|den)[ \t]+)$/iu

/** Who a clause speaks about. "you" is the subject unless the words before it make it an object ("write to you"). */
const WE = /(?<!\p{L})(?:we|nous|wir)(?!\p{L})/giu
const YOU =
  /(?<!(?:(?<!\p{L})(?:to|with|for|send|give|tell|contact|inform|refund|pay|let|nous|wir \p{L}+))\s+)(?<!\p{L})(?:you|vous|sie)(?!\p{L})/giu
/** "we must receive", "nous recevons", "bei uns eingehen": the sender waits for something the reader sends. */
const RECEIVES = /(?<!\p{L})(?:receive|hear from|recev|reçoi|reçu|erhalten|eingehen|eingeht)/iu
/** Spanish and Portuguese leave the subject out: "responderemos" is what the sender will do. */
const WE_WILL = /\p{L}(?:aremos|eremos|iremos)(?!\p{L})/iu

/** Whether the period is the reader's. What the sender promises to do in that time is no deadline for the reader. */
function readerActs(before: string, sentence: string): boolean {
  if (RECEIVES.test(sentence)) return true
  const at = (pattern: RegExp): number => [...before.matchAll(pattern)].at(-1)?.index ?? -1
  return at(WE) <= at(YOU) && !WE_WILL.test(before)
}

/** A full stop, a blank line, or the end of a short line such as "Date: 7 December 2026". */
const SENTENCE_END = /[.!?](?=\s|$)|\n\s*\n|\n(?=[ \t]*\p{Lu})/gu
const SHORT_LINE = 50

/** The sentence around a span, without the spaces before it. */
function sentenceAt(text: string, { start, end }: SourceSpan): SourceSpan {
  let from = 0
  let to = text.length
  for (const stop of text.matchAll(SENTENCE_END)) {
    const line = stop.index! - text.lastIndexOf('\n', stop.index! - 1)
    // A long line that ends before a capital is one sentence that the page wrapped.
    if (stop[0] === '\n' && line > SHORT_LINE) continue
    if (stop.index! < start) from = stop.index! + stop[0].length
    else if (stop.index! >= end) {
      to = stop.index!
      break
    }
  }
  return { start: from + text.slice(from, to).search(/\S/), end: to }
}

/** The one day the letter was written or issued, or undefined when it prints none or several. */
function issued(text: string): string | undefined {
  const dates = printedDates(text)
  for (const label of [ISSUED, DATED]) {
    const named = new Set(
      dates.filter((d) => label.test(text.slice(0, d.start))).map(({ date }) => date),
    )
    if (named.size > 0) return named.size === 1 ? [...named][0] : undefined
  }
  return
}

function add(from: string, n: number, unit: Unit, inclusive: boolean): string {
  const date = parseISODate(from)!
  if (unit === 'month') {
    const day = date.getUTCDate()
    date.setUTCDate(1)
    date.setUTCMonth(date.getUTCMonth() + n)
    // One month from 31 January is the last day of February.
    const days = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
    date.setUTCDate(Math.min(day, days))
  } else date.setUTCDate(date.getUTCDate() + n * (unit === 'week' ? 7 : 1))
  if (inclusive) date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

let last: { text: string; ends: PeriodEnd[] } | undefined

/** Every period the letter counts from its own date, with its last day, in the order the letter prints them. */
export function periodEnds(text: string): PeriodEnd[] {
  if (last?.text === text) return last.ends
  const ends = countPeriods(text)
  last = { text, ends }
  return ends
}

function countPeriods(text: string): PeriodEnd[] {
  const from = issued(text)
  if (!from) return []
  const ends: PeriodEnd[] = []
  const deadlines = printedDeadlines(text)
  for (const match of text.matchAll(PERIOD)) {
    const g = match.groups!
    const n = Number(/^\d+$/.test(g.n!) ? g.n : wordNumbers(g.n!)[0])
    if (!n) continue
    const unit: Unit = g.day ? 'day' : g.week ? 'week' : 'month'
    const span = { start: match.index!, end: match.index! + match[0].length }
    const sentence = sentenceAt(text, span)
    const words = text.slice(sentence.start, sentence.end)
    if (!readerActs(text.slice(sentence.start, span.start), words)) continue
    const date = add(from, n, unit, !!g.inclusive)
    // "within 14 days of the date of issue (that is, by 24 December 2026)": the letter shows how it counts. When it
    // counts another way, none of its periods is counted here.
    const printed = deadlines.find((d) => d.start >= span.end && d.end <= sentence.end)
    if (printed && printed.date !== date) return []
    ends.push({
      ...sentence,
      date,
      from,
      sentence: words.replace(/\s+/g, ' ').trim(),
    })
  }
  return ends
}

/** The period that ends on this day, or undefined. */
export function lastDay(text: string, date: string): PeriodEnd | undefined {
  return periodEnds(text).find((end) => end.date === date)
}
