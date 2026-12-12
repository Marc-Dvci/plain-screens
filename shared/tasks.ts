import { screenActions, type ScreenAction } from './actions'
import { isOverdue } from './dates'
import { evidence, linkInLetter, money, printedAmounts, type SourceSpan } from './facts'
import type { Fact, Letter } from './types'

type Source = Pick<
  Letter,
  'facts' | 'text' | 'program' | 'kind' | 'deadlines' | 'choice' | 'example'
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
  return evidence(key, record.text ?? '')[0]
}

function single(action: ScreenAction, kind: Fact['kind']) {
  const values = action.facts.filter((f) => f.kind === kind)
  return values.length === 1 ? values[0]?.value : undefined
}

export function checkedPhone(record: Source, phone: string) {
  const text = record.text ?? ''
  const labelled = evidence({ kind: 'phone', value: phone }, text).some((span) =>
    /(?:\b(?:phone|tel\.?|telephone|call|ring|enquiries|appointments|customer care|contact|helpline|reception|appeler|téléphone|telefon|teléfono|telefone)|هاتف)[:\s]*(?:us |on |at )?$/iu.test(
      text.slice(Math.max(0, span.start - 44), span.start),
    ),
  )
  return (
    labelled &&
    !!sourceFor(record, { kind: 'phone', value: phone }) &&
    /^\+?[\d ()-]+$/.test(phone) &&
    new Set(record.facts.filter((f) => f.kind === 'phone').map((f) => f.value)).size === 1
  )
}

// Look for conflicting fields in the original, including ones missing from the extraction.
function fieldsAgree(text: string, label: RegExp, values: SourceSpan[]) {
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

/** Resolve one printed offer. Ambiguous documents keep their source and help route. */
export function payment(record: Source, today = new Date()) {
  if (record.kind === 'fine' && record.choice !== 'pay') return
  const actions = screenActions(record.program).filter((a) => a.name === 'Pay')
  if (actions.length !== 1) return
  const action = actions[0]!
  const { amount, due, reference, iban = '', url = '' } = action.params
  const price = money(amount ?? '')
  const text = record.text ?? ''
  if (
    /\b(?:cancelled|superseded|correction|already paid|no payment (?:is )?(?:due|required)|no action (?:is )?required|disregard|ignore (?:this|the previous) (?:bill|notice|letter)|do not pay(?=[.!]))\b/i.test(
      text,
    )
  )
    return
  if (
    !amount ||
    !due ||
    !reference ||
    !price ||
    price.endsWith(':0') ||
    isOverdue(due, today) ||
    !record.deadlines.some((d) => d.date === due) ||
    money(single(action, 'amount') ?? '') !== price ||
    single(action, 'date') !== due
  )
    return
  const spans: Record<string, SourceSpan> = {}
  for (const [kind, value, key] of [
    ['amount', amount, 'amount'],
    ['date', due, 'due'],
    ['reference', reference, 'reference'],
    ['reference', iban, 'iban'],
  ] as const) {
    if (!value) continue
    const span = sourceFor(record, { kind, value })
    if (!span) return
    spans[key] = span
  }
  const ref = evidence({ kind: 'reference', value: reference }, text).find((s) =>
    /(?:\b(?:bill |payment )?ref(?:erence)?|\bPCN number|\bnotice \(PCN\) number)[:\s]*$/i.test(
      text.slice(0, s.start),
    ),
  )
  if (
    !ref ||
    !record.facts.some(
      (f) =>
        f.kind === 'reference' &&
        f.value === reference &&
        /(?:bill |payment )?ref(?:erence)?\b|\bPCN number/i.test(f.label),
    )
  )
    return
  if (
    !fieldsAgree(
      text,
      /^[ \t]*(?:(?:bill |payment )?ref(?:erence)?|PCN number|penalty charge notice \(PCN\) number)[:\s]+/gim,
      evidence({ kind: 'reference', value: reference }, text),
    )
  )
    return
  spans.reference = ref
  const bank = record.facts.filter((f) => f.kind === 'reference' && /iban/i.test(f.label))
  if (
    bank.some((f) => f.value !== iban) ||
    (iban && (!bank.length || !/\bIBAN[:\s]*$/i.test(text.slice(0, spans.iban!.start))))
  )
    return
  if (url) {
    if (!linkInLetter(url, text)) return
    const printed = url.replace(/^https:\/\//, '').replace(/\/$/, '')
    const start = text.indexOf(printed)
    if (
      start < 0 ||
      !/(?:online at|pay(?:ment)?(?: online)?(?: at)?|pay here)[:\s]*(?:https:\/\/)?$/i.test(
        text.slice(0, start),
      )
    )
      return
    spans.url = { start, end: start + printed.length }
  }
  if (!iban && !url) return
  if (
    !fieldsAgree(
      text,
      /^[ \t]*iban[:\s]+/gim,
      evidence({ kind: 'reference', value: iban }, text),
    ) ||
    !fieldsAgree(
      text,
      /^[ \t]*(?:pay online at|pay here|payment link)[:\s]+(?:https:\/\/)?/gim,
      spans.url ? [spans.url] : [],
    )
  )
    return
  const discounted =
    new Set(record.facts.filter((f) => f.kind === 'amount').map((f) => money(f.value))).size > 1
  const dates = evidence({ kind: 'date', value: due }, text)
  const amounts = evidence({ kind: 'amount', value: amount }, text)
  if (
    (record.kind !== 'fine' && printedAmounts(text).size !== 1) ||
    !fieldsAgree(text, /^[ \t]*(?:pay by(?![ \t]+phone)|due date)[:\s]+/gim, dates)
  )
    return
  for (const a of amounts) {
    for (const d of dates) {
      if (d.start < a.end || d.start - a.end > 95) continue
      const condition = text.slice(a.end, d.start).trim().replace(/\s+/g, ' ')
      if (
        discounted
          ? !/^discounted amount if paid within \d+ days by$/i.test(condition)
          : !/^(?:total amount due )?(?:pay )?(?:due )?by$/i.test(condition)
      )
        continue
      if (
        /\b(?:do not pay|cancelled|superseded|correction)\b/i.test(
          text.slice(Math.max(0, a.start - 60), a.start),
        )
      )
        continue
      const id = [price, due, reference, iban, url, condition, a.start, d.end].join('|')
      return {
        id,
        index: action.index,
        amount,
        due,
        reference,
        iban,
        url,
        condition,
        spans: { ...spans, amount: a, due: d, offer: { start: a.start, end: d.end } },
      }
    }
  }
  return
}

export function reminder(record: Source, index?: number) {
  const actions = screenActions(record.program).filter(
    (a) => a.name === 'Remind' && (index === undefined || a.index === index),
  )
  if (actions.length !== 1) return
  const action = actions[0]!
  const { date, title } = action.params
  if (
    !date ||
    !title ||
    single(action, 'date') !== date ||
    !sourceFor(record, { kind: 'date', value: date }) ||
    !record.deadlines.some((d) => d.date === date)
  )
    return
  if (record.kind !== 'appointment') return { date, title, appointment: undefined }
  const time = single(action, 'time'),
    location = single(action, 'place')
  if (
    !time ||
    !location ||
    !sourceFor(record, { kind: 'time', value: time }) ||
    !sourceFor(record, { kind: 'place', value: location })
  )
    return
  const text = record.text ?? ''
  const dates = evidence({ kind: 'date', value: date }, text)
  const slots = evidence({ kind: 'time', value: time }, text)
  const places = evidence({ kind: 'place', value: location }, text)
  const sameSlot = slots.some(
    (slot) =>
      dates.some(
        (d) =>
          slot.start >= d.end &&
          slot.start - d.end < 24 &&
          /^[\s,]*(?:at|time|à)?[:\s]*$/i.test(text.slice(d.end, slot.start)),
      ) &&
      places.some(
        (p) =>
          p.start >= slot.end &&
          p.start - slot.end < 32 &&
          /^[\s,]*(?:where|room|location|lieu)?[:\s]*$/i.test(text.slice(slot.end, p.start)),
      ),
  )
  if (
    !sameSlot ||
    new Set(record.facts.filter((f) => f.kind === 'time').map((f) => f.value)).size !== 1
  )
    return
  return { date, title, appointment: { time, location } }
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
