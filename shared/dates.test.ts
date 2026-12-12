import { describe, expect, it } from 'vitest'
import {
  daysUntil,
  formatDate,
  isOverdue,
  nextStep,
  parseISODate,
  plainAmounts,
  primaryAmount,
  primaryDate,
  relativeHint,
} from './dates'
import type { Fact } from './types'

const TODAY = new Date('2026-01-02T12:00:00Z')

describe('parseISODate', () => {
  it('accepts a real calendar day', () => {
    expect(parseISODate('2026-01-14')?.getUTCDate()).toBe(14)
  })
  it('rejects impossible days and other formats', () => {
    expect(parseISODate('2026-02-30')).toBeNull()
    expect(parseISODate('14/01/2026')).toBeNull()
    expect(parseISODate('2026-1-4')).toBeNull()
    expect(parseISODate('tomorrow')).toBeNull()
  })
})

describe('formatDate', () => {
  it('writes the date for the reader in English', () => {
    // 2026-01-13 is a Tuesday.
    expect(formatDate('2026-01-13', 'en')).toBe('Tuesday 13 January')
  })
  it('uses the screens language', () => {
    expect(formatDate('2026-01-13', 'fr')).toContain('janvier')
    expect(formatDate('2026-01-13', 'de')).toContain('Januar')
  })
})

describe('relativeHint', () => {
  it('names the near days', () => {
    expect(relativeHint('2026-01-02', 'en', TODAY)).toBe('today')
    expect(relativeHint('2026-01-03', 'en', TODAY)).toBe('tomorrow')
    expect(relativeHint('2026-01-01', 'en', TODAY)).toBe('yesterday')
  })
  it('counts days ahead and behind', () => {
    expect(relativeHint('2026-01-14', 'en', TODAY)).toBe('in 12 days')
    expect(relativeHint('2025-12-31', 'en', TODAY)).toBe('2 days late')
  })
  it('uses Ukrainian plurals', () => {
    expect(relativeHint('2026-01-04', 'uk', TODAY)).toBe('через 2 дні')
    expect(relativeHint('2026-01-14', 'uk', TODAY)).toBe('через 12 днів')
    expect(relativeHint('2026-01-23', 'uk', TODAY)).toBe('через 21 день')
  })
  it('uses the Arabic dual', () => {
    expect(relativeHint('2026-01-04', 'ar', TODAY)).toBe('خلال يومين')
  })
})

describe('daysUntil and isOverdue', () => {
  it('counts whole days', () => {
    expect(daysUntil('2026-01-14', TODAY)).toBe(12)
    expect(isOverdue('2025-12-31', TODAY)).toBe(true)
    expect(isOverdue('2026-01-14', TODAY)).toBe(false)
  })
})

describe('primaryDate and primaryAmount', () => {
  const facts: Fact[] = [
    { kind: 'amount', value: '84 euros', label: 'pay' },
    { kind: 'date', value: '2026-01-14', label: 'by' },
  ]
  it('prefers a deadline to a date fact', () => {
    expect(primaryDate(facts, [{ date: '2026-01-20', label: 'appeal' }], TODAY)).toBe('2026-01-20')
  })
  it('takes the earliest deadline still ahead, whatever order the model listed them in', () => {
    const deadlines = [
      { date: '2026-01-30', label: 'appeal' },
      { date: '2026-01-16', label: 'discount' },
      { date: '2025-12-20', label: 'issued' },
    ]
    expect(primaryDate(facts, deadlines, TODAY)).toBe('2026-01-16')
  })
  it('gives no fallback amount when the letter has several, so none is paired with the wrong date', () => {
    const two: Fact[] = [
      { kind: 'amount', value: '30 euros', label: 'discounted' },
      { kind: 'amount', value: '60 euros', label: 'full' },
    ]
    expect(primaryAmount(two)).toBeNull()
    expect(primaryAmount([...facts, { kind: 'amount', value: '84 euros', label: 'again' }])).toBe(
      '84 euros',
    )
  })
  it('takes the last deadline when all have passed', () => {
    const deadlines = [
      { date: '2025-12-01', label: 'a' },
      { date: '2025-12-20', label: 'b' },
    ]
    expect(primaryDate(facts, deadlines, TODAY)).toBe('2025-12-20')
  })
  it('falls back to the first date fact', () => {
    expect(primaryDate(facts, [])).toBe('2026-01-14')
    expect(primaryAmount(facts)).toBe('84 euros')
    expect(primaryAmount([{ kind: 'phone', value: '0800', label: 'call' }])).toBeNull()
  })
})

describe('nextStep', () => {
  it("takes the amount and its date from the same Pay action, not the letter's first amount", () => {
    const program = `root = Screens([s])\ns = Screen(Picture("pay"), "Amount", [], [b1])\nb1 = BigButton("Pay 30 euros", @Pay("30 euros", "88421376", "", "https://pay.example", "2026-12-24"), Picture("pay"))
f5 = Fact("amount", "60 euros", "Full charge")`
    expect(nextStep(program)).toEqual({ kind: 'pay', amount: '30 euros', date: '2026-12-24' })
  })

  it('falls back to a reminder when there is nothing to pay', () => {
    expect(
      nextStep(
        'root = Screens([s])\ns = Screen(Picture("date"), "Date", [], [b1])\nb1 = BigButton("Add", @Remind("2027-01-06", "Hospital appointment"))',
      ),
    ).toEqual({
      kind: 'remind',
      title: 'Hospital appointment',
      date: '2027-01-06',
    })
  })

  it('is null without a dated action', () => {
    expect(nextStep('b1 = BigButton("Done", @Done())')).toBeNull()
  })
})

describe('plainAmounts', () => {
  it.each([
    ['84.00 euros', '84 euros'],
    ['Pay 84,00 euros now.', 'Pay 84 euros now.'],
    ['84.50 euros', '84.50 euros'],
    ['Room 12', 'Room 12'],
  ])('writes %j as %j', (text, expected) => {
    expect(plainAmounts(text)).toBe(expected)
  })
})
