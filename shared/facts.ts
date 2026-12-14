import { MONTH_NAMES } from './months'
import { parseISODate } from './dates'
import type { Fact } from './types'

/**
 * Number matching between the letter, its extracted facts and the screens.
 *
 * Letters print one number with spaces, dots, dashes, slashes or colons inside it ("020 917 0199", "84.00",
 * "14/01/2026", "09:30"). A printed number is read whole, as a token, and compared by its digits, so the same
 * number written two ways still matches. Numbers are never searched for inside other numbers: "17" is not in
 * "020 917 0199".
 */

/** Remove the separators letters use inside numbers: spaces, dots and dashes. */
export function normalizeSeparators(value: string): string {
  return value.replace(/[\s.\-–—]/g, '')
}

/** Maximal runs of digits, after separator normalisation. */
export function digitRuns(value: string): string[] {
  return normalizeSeparators(value).match(/\d+/g) ?? []
}

/** A printed number: digit groups joined by one separator each ("020 917 0199", "84.00", "09:30"). */
const NUMBER = /\d+(?:[ .:,/\-–](?=\d)\d+)*/g

/** The numbers printed in a text, each as its digits only. */
export function numberTokens(text: string): string[] {
  return (text.match(NUMBER) ?? []).map((token) => token.replace(/\D/g, ''))
}

/**
 * Small numbers letters write as words ("about thirty minutes", "dix minutes"), in the languages the app reads.
 * A screen writes numbers as digits, so "30 minutes" on a screen is the letter's "thirty minutes".
 */
const NUMBER_WORDS: Record<string, number> = Object.fromEntries(
  [
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty',
    'zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize',
    'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince',
    'null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf',
    'zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze',
    'zero jeden dwa trzy cztery pięć sześć siedem osiem dziewięć dziesięć jedenaście dwanaście',
    'صفر واحد اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة عشرة',
    'صفر واحدة اثنتان ثلاث أربع خمس ست سبع ثماني تسع عشر',
    'нуль один два три чотири пять шість сім вісім девять десять одинадцять дванадцять',
  ].flatMap((line) => line.split(' ').map((word, n) => [word, n] as [string, number])),
)
Object.assign(NUMBER_WORDS, {
  une: 1,
  una: 1,
  uma: 1,
  ein: 1,
  eine: 1,
  duas: 2,
  vingt: 20,
  veinte: 20,
  zwanzig: 20,
  vinte: 20,
  thirty: 30,
  trente: 30,
  treinta: 30,
  dreißig: 30,
  trinta: 30,
  forty: 40,
  quarante: 40,
  cuarenta: 40,
  vierzig: 40,
  quarenta: 40,
  fifty: 50,
  cinquante: 50,
  cincuenta: 50,
  fünfzig: 50,
  cinquenta: 50,
  sixty: 60,
  soixante: 60,
  sesenta: 60,
  sechzig: 60,
  sessenta: 60,
  ninety: 90,
  hundred: 100,
  dwadzieścia: 20,
  trzydzieści: 30,
  czterdzieści: 40,
  pięćdziesiąt: 50,
  septante: 70,
  huitante: 80,
  nonante: 90,
  عشرون: 20,
  عشرين: 20,
  ثلاثون: 30,
  ثلاثين: 30,
  أربعون: 40,
  أربعين: 40,
  خمسون: 50,
  خمسين: 50,
  ستون: 60,
  ستين: 60,
  двадцять: 20,
  тридцять: 30,
  сорок: 40,
  пятдесят: 50,
})

/**
 * One number written as joined words: "twenty-five" is 25. French counts some of its tens in other numbers:
 * "dix-sept" is 17, "soixante-dix" 70 and "quatre-vingt-dix" 90.
 */
function joinedNumber(words: string[]): number | undefined {
  if (words[0] === 'quatre' && /^vingts?$/.test(words[1] ?? '')) {
    const rest = words.length > 2 ? joinedNumber(words.slice(2)) : 0
    return rest !== undefined && rest < 20 ? 80 + rest : undefined
  }
  const first = NUMBER_WORDS[words[0] ?? '']
  if (first === undefined || words.length === 1) return first
  const rest = joinedNumber(words.slice(1))
  if (rest === undefined || rest === 0) return undefined
  if (first === 10) return rest >= 7 && rest <= 9 ? 10 + rest : undefined
  if (first < 20 || first > 90) return undefined
  return rest < (words[0] === 'soixante' ? 20 : 10) ? first + rest : undefined
}

/** The numbers a text writes as words, as digits ("twenty-five" gives 25). */
export function wordNumbers(text: string): string[] {
  // Ukrainian writes an apostrophe inside some numbers ("п’ять"): it is dropped before matching.
  const words =
    text
      .toLowerCase()
      .replace(/(\p{L})['’](\p{L})/gu, '$1$2')
      .match(/\p{L}+(?:-\p{L}+)*/gu) ?? []
  return words.flatMap((word) => {
    const value = joinedNumber(word.split('-').filter((part) => part !== 'et'))
    return value === undefined ? [] : [String(value)]
  })
}

export interface SourceSpan {
  start: number
  end: number
}

const currency: Record<string, string> = {
  euro: 'EUR',
  euros: 'EUR',
  eur: 'EUR',
  '€': 'EUR',
  '£': 'GBP',
  gbp: 'GBP',
  pound: 'GBP',
  pounds: 'GBP',
  $: 'USD',
  usd: 'USD',
  dollar: 'USD',
  dollars: 'USD',
  zł: 'PLN',
  pln: 'PLN',
  '₴': 'UAH',
  uah: 'UAH',
}
const unit = '(?:euros?|eur|€|£|gbp|pounds?|\\$|usd|dollars?|zł|pln|₴|uah)'
const digits = '(?:\\d{1,3}(?:[., \\u00a0]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?'
const moneyPattern = `(?<![\\p{L}\\d.,+\\-])(?:${unit}[ \\t]*${digits}|${digits}[ \\t]*${unit})(?![\\p{L}\\d]|[.,]\\d)`

/** Every amount a text prints, with its currency and minor units, including ones the model overlooked. */
export function amountSpans(text: string): (SourceSpan & { amount: string })[] {
  return Array.from(text.matchAll(new RegExp(moneyPattern, 'giu'))).flatMap((m) => {
    const amount = money(m[0])
    return amount ? [{ amount, start: m.index!, end: m.index! + m[0].length }] : []
  })
}

export function printedAmounts(text: string): Set<string> {
  return new Set(amountSpans(text).map((a) => a.amount))
}

const IBAN =
  /(?<![\p{L}\d])[A-Z]{2}\d{2}(?:[ \u00a0]?[A-Z0-9]{4}){2,7}(?:[ \u00a0]?[A-Z0-9]{1,3})?(?![\p{L}\d])/gu

/** An IBAN carries its own check digits (ISO 7064, mod 97), so a digit misread from a photo is caught here. */
export function validIban(value: string): boolean {
  const compact = value.replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) return false
  let rest = 0
  for (const c of compact.slice(4) + compact.slice(0, 4)) {
    const n = parseInt(c, 36)
    rest = (rest * (n > 9 ? 100 : 10) + n) % 97
  }
  return rest === 1
}

/** The distinct IBANs a text prints, without their spaces. */
export function printedIbans(text: string): Set<string> {
  return new Set((text.match(IBAN) ?? []).map((iban) => iban.replace(/\s/g, '')))
}

/** Compare a full amount and currency, keeping cents out of integer reference numbers. */
export function money(value: string): string | null {
  const match = new RegExp('^' + moneyPattern + '$', 'iu').exec(value.trim())
  if (!match) return null
  const name = match[0].replace(/[0-9.,\s]/g, '').toLowerCase()
  const number = match[0].replace(/[^\d.,\s]/g, '').trim()
  const cents = /[.,](\d{1,2})$/.exec(number)
  const major = number.slice(0, cents?.index ?? number.length)
  if (
    /[.,\s]/.test(major) &&
    (!/^\d{1,3}([.,\s])\d{3}(?:\1\d{3})*$/.test(major) || (cents && major.includes(cents[0][0]!)))
  )
    return null
  const minor = Number(major.replace(/\D/g, '')) * 100 + Number((cents?.[1] ?? '').padEnd(2, '0'))
  return currency[name] && Number.isSafeInteger(minor) ? currency[name] + ':' + minor : null
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function datePattern(value: string): RegExp | null {
  if (!parseISODate(value)) return null
  const [year, month, day] = value.split('-')
  const m = Number(month),
    d = Number(day)
  const names = MONTH_NAMES[m - 1]?.join('|')
  const date = `(?:${value}|0?${d}[/.-]0?${m}[/.-]${year}|0?${d}\\.?\\s+(?:de\\s+)?(?:${names})\\.?\\s+(?:de\\s+)?${year}|(?:${names})\\s+0?${d},?\\s+${year})`
  return new RegExp(`(?<!\\d)${date}(?!\\d)`, 'giu')
}

/** Between two words of an address: a comma (maybe ending its line), one line break, or spaces. */
const ADDRESS_BREAK = '(?:[ \\t]*,[ \\t]*(?:\\r?\\n[ \\t]*)?|[ \\t]*\\r?\\n[ \\t]*|[ \\t]+)'

export function evidence(fact: Pick<Fact, 'kind' | 'value'>, text: string): SourceSpan[] {
  const value = fact.value.trim()
  if (!value) return []
  let pattern: RegExp | null
  if (fact.kind === 'date') pattern = datePattern(value)
  else if (fact.kind === 'amount') {
    if (!money(value)) return []
    pattern = new RegExp(moneyPattern, 'giu')
  } else if (fact.kind === 'phone') {
    if (!/^\+?[\d ()-]+$/.test(value) || !/^\d{6,15}$/.test(value.replace(/\D/g, ''))) return []
    pattern = /((?<![\d+])\+?\d(?:(?:[ -]{0,2}|\)[ -]?|[ -]?\(0\)[ -]?)\d){5,14})(?!\d|[ -]+\d)/g
  } else {
    if (fact.kind === 'time' && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return []
    // An address is often printed over several lines and copied on one, with commas or spaces where the lines
    // ended: between two of its words, a comma, a line break or spaces all read the same.
    const exact =
      fact.kind === 'place'
        ? value
            .split(/[\s,]+/)
            .filter(Boolean)
            .map(escaped)
            .join(ADDRESS_BREAK)
        : escaped(value).replace(/\s+/g, '[ \\t]+')
    pattern = new RegExp(`(?<![\\p{L}\\d])${exact}(?![\\p{L}\\d])`, 'giu')
  }
  if (!pattern) return []
  const spans: SourceSpan[] = []
  for (const match of text.matchAll(pattern)) {
    const start = match.index!,
      end = start + match[0].length
    if (
      fact.kind === 'reference' &&
      (/[\p{L}\d][./_-]$/u.test(text.slice(0, start)) || /^[./_-][\p{L}\d]/u.test(text.slice(end)))
    )
      continue
    if (fact.kind === 'amount' && money(match[0]) !== money(value)) continue
    if (fact.kind === 'phone' && match[0].replace(/[ ()-]/g, '') !== value.replace(/[ ()-]/g, ''))
      continue
    if (
      fact.kind === 'reference' &&
      /^\d/.test(value) &&
      (/\d[ .:/-]$/.test(text.slice(0, start)) || /^[ .:/-]\d/.test(text.slice(end)))
    )
      continue
    spans.push({ start, end })
  }
  return spans
}

/**
 * A sentence the model copied from the letter, as the letter prints it, or undefined when the letter does not say it.
 * Line breaks, spaces and quotation marks may differ; the words may not.
 */
export function quoteInText(quote: string, text: string): string | undefined {
  const words = quote.match(/[\p{L}\d]+/gu) ?? []
  if (words.length < 3) return
  const pattern = new RegExp(
    `(?<![\\p{L}\\d])${words.join('[^\\p{L}\\d]{1,4}')}(?![\\p{L}\\d])`,
    'iu',
  )
  return pattern.exec(text)?.[0].replace(/\s+/g, ' ')
}

export function filterFactsByText(facts: Fact[], text: string): Fact[] {
  return facts.filter((fact) => evidence(fact, text).length > 0)
}

/** A complete printed destination, including path and query. */
export function linkInLetter(url: string, text: string): boolean {
  try {
    const parsed = new URL(url)
    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password ||
      parsed.port ||
      /[\s\\]/.test(url)
    )
      return false
    const site =
      parsed.host + (parsed.pathname === '/' ? '' : parsed.pathname) + parsed.search + parsed.hash
    const literal = escaped(site)
    return new RegExp(`(?:^|[\\s(])(?:https://)?${literal}/?(?=$|\\s|[),.;](?:$|\\s))`).test(text)
  } catch {
    return false
  }
}

/**
 * Every number a screen is allowed to print, as digits: each number in the letter's facts, read whole. An amount
 * also allows its whole units ("84" for "84.00 euros") and a time its unpadded hour ("9:30" for "09:30"). Dates
 * are written by the app from date facts, so a date's day or month alone is not a number a sentence may print.
 */
export function allowedNumbers(facts: Fact[]): Set<string> {
  const allowed = new Set<string>()
  for (const fact of facts) {
    if (fact.kind === 'amount') {
      const key = money(fact.value)
      if (key) {
        allowed.add(key)
        const minor = Number(key.split(':')[1])
        if (minor % 100 === 0) allowed.add(String(minor / 100))
      }
      continue
    }
    for (const token of numberTokens(fact.value)) allowed.add(token)
    for (const token of wordNumbers(fact.value)) allowed.add(token)
    const time = /^(\d{1,2}):(\d{2})/.exec(fact.value.trim())
    if (time) allowed.add(`${Number(time[1])}${time[2]}`)
  }
  return allowed
}

/** Numbers printed in a piece of screen text that no fact accounts for. */
export function unexplainedNumbers(text: string, allowed: Set<string>): string[] {
  const missing: string[] = []
  const rest = text.replace(new RegExp(moneyPattern, 'giu'), (raw: string) => {
    const key = money(raw)
    if (!key || !allowed.has(key)) missing.push(raw.replace(/\D/g, ''))
    return ' '
  })
  return [...missing, ...numberTokens(rest).filter((token) => !allowed.has(token))]
}
