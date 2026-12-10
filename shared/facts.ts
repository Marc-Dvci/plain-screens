import { namesMonth } from './months'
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
  двадцять: 20,
  тридцять: 30,
  сорок: 40,
  пятдесят: 50,
})

/** The numbers a text writes as words, as digits ("twenty-five" gives 25). */
export function wordNumbers(text: string): string[] {
  const found: string[] = []
  // Ukrainian writes an apostrophe inside some numbers ("п’ять"): it is dropped before matching.
  const words =
    text
      .toLowerCase()
      .replace(/(\p{L})['’](\p{L})/gu, '$1$2')
      .match(/\p{L}+(?:-\p{L}+)?/gu) ?? []
  for (const word of words) {
    const [tens, unit] = word.split('-')
    const a = NUMBER_WORDS[tens!]
    if (a === undefined) continue
    const b = unit === undefined ? 0 : NUMBER_WORDS[unit]
    if (b === undefined) continue
    found.push(String(a + (a >= 20 && b < 10 ? b : 0)))
  }
  return found
}

/**
 * The numbers a letter prints: `whole` holds each printed number read whole (and the numbers it writes in words);
 * `parts` also holds each group of a number ("14", "01", "2026" in "14/01/2026"), for checking a date's day and year.
 */
function letterNumbers(text: string): { whole: Set<string>; parts: Set<string> } {
  const whole = new Set<string>(wordNumbers(text))
  const parts = new Set<string>(whole)
  for (const token of text.match(NUMBER) ?? []) {
    const groups = token.match(/\d+/g) ?? []
    whole.add(groups.join(''))
    parts.add(groups.join(''))
    for (const group of groups) parts.add(group)
    // An amount printed with cents ("84.00") is also the whole-unit amount ("84").
    const cents = /^(\d+)[.,]\d{2}$/.exec(token)
    if (cents) whole.add(cents[1]!)
  }
  return { whole, parts }
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Keep only facts whose numbers the letter really prints. Facts without digits (a place name, a person) carry
 * no number to verify and stay. A date is extracted as YYYY-MM-DD but printed many ways ("14/01/2026",
 * "14 January 2026", "Wednesday 6 January"): its year and day must be printed, and its month too, as a word in
 * any language the app reads or inside a numeric date.
 */
export function filterFactsByText(facts: Fact[], text: string): Fact[] {
  const { whole, parts } = letterNumbers(text)
  // Years the letter prints; a date printed without one ("Wednesday 6 January") takes a year close to them.
  const years = [...parts].filter((n) => /^(19|20)\d\d$/.test(n)).map(Number)
  return facts.filter((fact) => {
    const iso = ISO_DATE.exec(fact.value.trim())
    if (iso) {
      const [, year, month, day] = iso as unknown as [string, string, string, string]
      const d = String(Number(day))
      const m = String(Number(month))
      const dayOk = parts.has(day) || parts.has(d)
      const numeric = [
        `${day}${month}${year}`,
        `${d}${m}${year}`,
        `${d}${month}${year}`,
        `${year}${month}${day}`,
      ]
      const monthOk = namesMonth(text, Number(month) - 1) || numeric.some((n) => whole.has(n))
      const yearOk =
        parts.has(year) || years.length === 0 || years.some((y) => Math.abs(y - Number(year)) <= 1)
      return yearOk && dayOk && monthOk
    }
    return numberTokens(fact.value).every((token) => whole.has(token))
  })
}

/**
 * Whether a web link is one the letter prints: its host (without "www.") appears in the letter's words. A link the
 * model wrote but the letter does not give is never offered to the reader, so "Open my bank" cannot lead elsewhere.
 */
export function linkInLetter(url: string, text: string): boolean {
  let host: string
  try {
    const parsed = new URL(url.trim())
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    host = parsed.hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return false
  }
  if (!host.includes('.')) return false
  // The whole site name, not a piece of a longer one: "parking.example" is not in "brookside-parking.example".
  const escaped = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[^a-z0-9.-])(?:www\\.)?${escaped}(?![a-z0-9-]|\\.[a-z0-9])`).test(
    text.toLowerCase(),
  )
}

/**
 * Every number a screen is allowed to print, as digits: each number in the letter's facts, read whole. An amount
 * also allows its whole units ("84" for "84.00 euros") and a time its unpadded hour ("9:30" for "09:30"). Dates
 * are written by the app from date facts, so a date's day or month alone is not a number a sentence may print.
 */
export function allowedNumbers(facts: Fact[]): Set<string> {
  const allowed = new Set<string>()
  for (const fact of facts) {
    for (const token of numberTokens(fact.value)) allowed.add(token)
    for (const token of wordNumbers(fact.value)) allowed.add(token)
    const time = /^(\d{1,2}):(\d{2})/.exec(fact.value.trim())
    if (time) allowed.add(`${Number(time[1])}${time[2]}`)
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

/** Numbers printed in a piece of screen text that no fact accounts for. */
export function unexplainedNumbers(text: string, allowed: Set<string>): string[] {
  return numberTokens(text).filter((token) => !allowed.has(token))
}
