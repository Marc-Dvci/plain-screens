import { screenActions, type ScreenAction } from './actions'
import { isOverdue, parseISODate } from './dates'
import {
  evidence,
  linkInLetter,
  money,
  printedAmounts,
  printedIbans,
  validIban,
  type SourceSpan,
} from './facts'
import { printedOffers } from './offers'
import { lastDay, periodEnds } from './periods'
import { printedDates } from './printed-dates'
import type { Fact, Letter } from './types'

/**
 * Which buttons of an answer the letter backs. The screens show a button only when it passes here, and the checker
 * reports one that does not, so the repair step can fix it before the reader sees the screen.
 */
export type Source = Pick<
  Letter,
  'facts' | 'text' | 'program' | 'kind' | 'deadlines' | 'choice' | 'exclusive'
>
type Key = Pick<Fact, 'kind' | 'value'>

export function sourceFor(record: Source, key: Key): SourceSpan | undefined {
  const matches = record.facts.some(
    (f) =>
      f.kind === key.kind &&
      (key.kind === 'amount'
        ? !!money(key.value) && money(f.value) === money(key.value)
        : f.value.trim() === key.value.trim()),
  )
  if (!matches) return
  const text = record.text ?? ''
  return evidence(key, text)[0] ?? (key.kind === 'date' ? lastDay(text, key.value) : undefined)
}

const shown = (action: ScreenAction, kind: Fact['kind']): string[] =>
  action.facts.filter((f) => f.kind === kind).map((f) => f.value)

// ─── Calls ───────────────────────────────────────────────────────────────

/** Labels that make the number after them an identifier, whatever the model called it. */
const IDENTIFIER =
  /(?<!\p{L})(?:(?:(?:account|customer|client|bill|invoice|policy|hospital|patient|case|claim|notice|pcn|member(?:ship)?|meter|vehicle|compte|dossier|facture|contrat|allocataire|konto|kunden|rechnungs|vertrags|cuenta|factura|expediente|cliente|conta|fatura|processo)(?:[\s-]*(?:number|no\.?|nr\.?|n[°º]\.?|id|nummer|número)|(?=\s*:)))|iban|bic|ref(?:erence)?\.?|référence|referencia|referência|aktenzeichen|numer (?:konta|sprawy|klienta)|номер (?:рахунку|справи)|رقم (?:الحساب|الملف))[\s:#-]*$/iu
const PHONE_WORD =
  /(?<!\p{L})(?:phone|telephone|tel|call|ring|dial|helpline|hotline|enquiries|reception|contact|reach|appeler|appelez|téléphon\p{L}*|tél|joindre|telefon\p{L}*|anrufen|rufen|llam\p{L}*|teléfono|lig\p{L}*|zadzwo\p{L}*|дзвон\p{L}*|зателефон\p{L}*|тел)(?!\p{L})|هاتف|اتصل/iu

/** A phone number the letter prints as one: written like one or named as one, and never an account number. */
export function checkedPhone(record: Source, phone: string): boolean {
  const text = record.text ?? ''
  if (!/^\+?[\d ()-]+$/.test(phone) || !sourceFor(record, { kind: 'phone', value: phone }))
    return false
  const spans = evidence({ kind: 'phone', value: phone }, text)
  if (spans.some((span) => IDENTIFIER.test(text.slice(Math.max(0, span.start - 60), span.start))))
    return false
  if (/^(?:\+|0)/.test(phone.trim())) return true
  return spans.some((span) =>
    PHONE_WORD.test(text.slice(Math.max(0, span.start - 80), Math.min(text.length, span.end + 40))),
  )
}

// ─── Payments ────────────────────────────────────────────────────────────

const WITHDRAWN =
  /\b(?:cancelled|superseded|correction|already paid|no payment (?:is )?(?:due|required)|nothing to pay|no action (?:is )?required|disregard|ignore (?:this|the previous) (?:bill|notice|letter)|do not pay(?=[.!]))\b/i
const PAYMENT_REFERENCE =
  /(?:\b(?:bill|payment|invoice|notice|pcn|penalty charge notice|fine|ticket)(?: \([^)\n]*\))? (?:ref(?:erence)?|number|no\.?)|\bref(?:erence)?|référence(?: de paiement)?|numéro de facture|rechnungsnummer|verwendungszweck|referencia|referência|numer faktury|номер рахунку)/i
const PAY_WORD = /pay|paid|paiement|règle|zahl|überweis|pag[aou]|płat|zapłac|оплат|сплат|دفع|سداد/i
/** Words for disagreeing with the letter: a link, a sentence or a day about that is not about paying. */
export const OTHER_PURPOSE =
  /appeal|challeng|dispute|complain|contest|réclam|widerspruch|einspruch|recurs|reclam|recours|reconsider|disagree|odwoł|оскарж/i

/** Every "label: value" line in the letter with this label must agree, including ones the model left out. */
function fieldsAgree(text: string, label: RegExp, values: SourceSpan[]): boolean {
  for (const match of text.matchAll(label)) {
    const start = match.index! + match[0].length
    if (
      !values.some(
        (v) => v.start === start && /^[ \t]*[.,;]?[ \t]*(?:\r?\n|$)/.test(text.slice(v.end)),
      )
    )
      return false
  }
  return true
}

/** The web addresses the letter prints for paying, and not for an appeal or a complaint. */
function paymentLinks(text: string): { site: string; start: number; end: number }[] {
  const links = []
  for (const match of text.matchAll(
    /(?<![\w@.-])(?:https:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s"<>)]*)?(?!@)/gi,
  )) {
    const site = match[0].replace(/[.,;:]+$/, '')
    const start = match.index!
    const line = text.lastIndexOf('\n', start) + 1
    const sentences = text.slice(line, start).split(/[.!?]\s+/)
    const near = sentences.slice(-2).join(' ')
    if (OTHER_PURPOSE.test(sentences.at(-1)! + ' ' + site)) continue
    if (PAY_WORD.test(near + ' ' + site)) links.push({ site, start, end: start + site.length })
  }
  return links
}
const bare = (url: string): string => url.replace(/^https:\/\//i, '').replace(/\/$/, '')

export interface Payment {
  id: string
  index: number
  amount: string
  due: string
  reference: string
  iban: string
  url: string
  spans: Record<string, SourceSpan>
}

/**
 * The payment a button offers, or the reason the letter does not back it. The amount and its deadline must be one
 * of the letter's own offers; the reference, the bank account and the web address must be the ones it prints.
 */
export function checkPayment(
  record: Source,
  action: ScreenAction,
  today = new Date(),
): Payment | string {
  const text = record.text ?? ''
  const { amount = '', due = '', reference = '', iban = '', url: printed = '' } = action.params
  // Letters print addresses without their scheme; the app only ever opens https.
  const url = printed && !/^[a-z]+:/i.test(printed) ? 'https://' + printed : printed
  if (record.exclusive && record.choice?.kind !== 'pay')
    return 'Write no payment button before the reader has chosen to pay.'
  if (WITHDRAWN.test(text)) return 'The letter does not ask for a payment now. Remove this button.'
  const price = money(amount)
  if (!price || price.endsWith(':0') || !sourceFor(record, { kind: 'amount', value: amount }))
    return `The letter does not print the amount "${amount}". Copy it from the facts.`
  if (!parseISODate(due) || !sourceFor(record, { kind: 'date', value: due }))
    return `The letter does not print the date "${due}". Copy the payment deadline from the facts.`
  if (
    !shown(action, 'amount').some((v) => money(v) === price) ||
    !shown(action, 'date').includes(due)
  )
    return `Show the amount "${amount}" and its deadline "${due}" as Facts on the same screen as this button.`
  const offers = printedOffers(text)
  const offer = offers.find((o) => o.amount === price && o.date === due)
  if (!offer)
    return `The letter does not ask for "${amount}" by ${due}. Use an amount with its own deadline, or remove this button.`
  const several = printedAmounts(text).size > 1
  // An amount with a deadline that the model never extracted: the facts are incomplete, so nothing is offered.
  if (
    offers.some(
      (o) => !record.facts.some((f) => f.kind === 'amount' && money(f.value) === o.amount),
    )
  )
    return 'The letter prints another payment that is not in the facts. Remove this button.'
  // A reduced amount ends with its deadline. A bill with one amount is still owed after it.
  if (several && isOverdue(due, today)) return 'This offer has ended. Remove this button.'
  if (
    !several &&
    !fieldsAgree(
      text,
      /^[ \t]*(?:pay by(?![ \t]+phone)|due date)[:\s]+/gim,
      evidence({ kind: 'date', value: due }, text),
    )
  )
    return 'The letter prints two payment dates. Remove this button.'

  const spans: Record<string, SourceSpan> = { offer }
  const labelled = new RegExp(PAYMENT_REFERENCE.source + '[:\\s]*$', 'iu')
  const isPaymentReference = (value: string): boolean =>
    evidence({ kind: 'reference', value }, text).some((s) => labelled.test(text.slice(0, s.start)))
  if (reference) {
    const span = sourceFor(record, { kind: 'reference', value: reference })
    if (!span)
      return `The letter does not print the reference "${reference}". Copy it from the facts.`
    const named = record.facts.some((f) => f.kind === 'reference' && isPaymentReference(f.value))
    if (named && !isPaymentReference(reference))
      return `"${reference}" is not the payment reference. Copy the payment reference from the facts.`
    if (
      !fieldsAgree(
        text,
        /^[ \t]*(?:(?:bill |payment )?ref(?:erence)?|PCN number|penalty charge notice \(PCN\) number)[:\s]+/gim,
        evidence({ kind: 'reference', value: reference }, text),
      )
    )
      return 'The letter prints two payment references. Remove this button.'
    spans.reference = span
  }
  const ibans = printedIbans(text)
  if (iban) {
    const span = evidence({ kind: 'reference', value: iban }, text)[0]
    if (!span || !validIban(iban) || ibans.size !== 1 || !ibans.has(iban.replace(/\s/g, '')))
      return `The bank account "${iban}" is not the one the letter prints. Copy it from the facts or use "".`
    spans.iban = span
  } else if (ibans.size > 0 && !url) return 'Give the bank account the letter prints as iban.'
  if (url) {
    const links = paymentLinks(text)
    const link = links.find((l) => bare(l.site) === bare(url))
    if (!linkInLetter(url, text) || !link || new Set(links.map((l) => bare(l.site))).size !== 1)
      return `The letter does not give "${printed}" as its address to pay. Copy the payment address or use "".`
    spans.url = link
  }
  if (!reference && !iban && !url)
    return 'Give the payment reference, the bank account or the web address.'
  const id = [price, due, reference, iban, url, offer.start, offer.end].join('|')
  return { id, index: action.index, amount, due, reference, iban, url, spans }
}

/** The first payment the screens offer that the letter backs, or the one on a given screen. */
export function payment(record: Source, today = new Date(), index?: number): Payment | undefined {
  for (const action of screenActions(record.program)) {
    if (action.name !== 'Pay' || (index !== undefined && action.index !== index)) continue
    const result = checkPayment(record, action, today)
    if (typeof result !== 'string') return result
  }
  return
}

// ─── Reminders ───────────────────────────────────────────────────────────

export interface Reminder {
  date: string
  title: string
  appointment?: { time: string; location?: string }
}

/** A date to save in the calendar: printed in the letter, or the last day of a period it gives, and still ahead. */
export function checkReminder(
  record: Source,
  action: ScreenAction,
  today = new Date(),
): Reminder | string {
  const { date = '', title = '' } = action.params
  if (!parseISODate(date) || !title || !sourceFor(record, { kind: 'date', value: date }))
    return `The letter does not print the date "${date}". Copy it from the facts.`
  if (!shown(action, 'date').includes(date))
    return `Show the date "${date}" as a Fact on the same screen as this button.`
  const period = periodEnds(record.text ?? '').filter((end) => end.from === date)
  if (period.length > 0)
    return `${date} is the day the letter was written. Use the last day, ${period.map((end) => end.date).join(' or ')}, in this button and in a date Fact.`
  if (isOverdue(date, today)) return 'This date has passed. Remove this button.'
  const time = shown(action, 'time')[0]
  const location = shown(action, 'place')[0]
  const slots = time ? timesOn(record, date, time) : []
  // With no time the letter ties to this date, the calendar gets the whole day.
  if (!time || slots.length === 0) return { date, title }
  const here = location && slots.some((slot) => placeAt(record, slot, location))
  return { date, title, appointment: here ? { time, location } : { time } }
}

/** Where the letter prints this time for this date: after it, with no other date in between. */
function timesOn(record: Source, date: string, time: string): SourceSpan[] {
  const text = record.text ?? ''
  if (!sourceFor(record, { kind: 'time', value: time })) return []
  const dates = printedDates(text)
  return evidence({ kind: 'time', value: time }, text).filter((slot) => {
    const last = dates.filter((d) => d.end <= slot.start).at(-1)
    return last?.date === date && slot.start - last.end < 60
  })
}

/** True when the letter prints this place close after that time and before any other date. */
function placeAt(record: Source, slot: SourceSpan, place: string): boolean {
  const text = record.text ?? ''
  if (!sourceFor(record, { kind: 'place', value: place })) return false
  const dates = printedDates(text)
  return evidence({ kind: 'place', value: place }, text).some(
    (p) =>
      p.start >= slot.end &&
      p.start - slot.end < 120 &&
      !dates.some((d) => d.start >= slot.end && d.end <= p.start),
  )
}

export function reminder(record: Source, index?: number, today = new Date()): Reminder | undefined {
  for (const action of screenActions(record.program)) {
    if (action.name !== 'Remind' || (index !== undefined && action.index !== index)) continue
    const result = checkReminder(record, action, today)
    if (typeof result !== 'string') return result
  }
  return
}

// ─── Every button ────────────────────────────────────────────────────────

/** Why the letter does not back this button, or null when it does. */
export function actionProblem(
  record: Source,
  action: ScreenAction,
  today = new Date(),
): string | null {
  switch (action.name) {
    case 'Pay': {
      const result = checkPayment(record, action, today)
      return typeof result === 'string' ? result : null
    }
    case 'Remind': {
      const result = checkReminder(record, action, today)
      return typeof result === 'string' ? result : null
    }
    case 'Call':
      return checkedPhone(record, action.params.phone ?? '')
        ? null
        : `The letter does not print "${action.params.phone ?? ''}" as a phone number. Copy one from the facts.`
    case 'AskHelper':
      return action.params.summary ? null : 'Write a short summary for the helper.'
    case 'Done':
      return null
    default:
      return 'A button uses one of @Pay, @Call, @Remind, @AskHelper or @Done.'
  }
}

export function matches(
  action: ScreenAction,
  name: string,
  params: Record<string, unknown>,
  index: number,
): boolean {
  return (
    action.index === index &&
    action.name === name &&
    Object.entries(action.params).every(([key, v]) => v === (params[key] ?? '')) &&
    Object.entries(params).every(([key, v]) => v === undefined || v === action.params[key])
  )
}
