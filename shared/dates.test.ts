import { describe, expect, it } from 'vitest'
import {
  dateHint,
  daysUntil,
  formatDate,
  isOverdue,
  parseISODate,
  plainAmounts,
  relativeHint,
} from './dates'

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

describe('dateHint', () => {
  const deadlines = [{ date: '2025-12-31', label: 'Pay by' }]
  it('says late only for a deadline of the letter', () => {
    expect(dateHint('2025-12-31', 'en', deadlines, TODAY)).toBe('2 days late')
    // The day the letter was written has passed too, and nobody is late for it.
    expect(dateHint('2025-12-20', 'en', deadlines, TODAY)).toBeNull()
    expect(dateHint('2026-01-01', 'en', deadlines, TODAY)).toBeNull()
  })
  it('counts the days to any date ahead', () => {
    expect(dateHint('2026-01-14', 'en', [], TODAY)).toBe('in 12 days')
    expect(dateHint('2026-01-02', 'en', [], TODAY)).toBe('today')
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
