import { describe, expect, it } from 'vitest'
import {
  allowedNumbers,
  digitRuns,
  filterFactsByText,
  normalizeSeparators,
  unexplainedNumbers,
} from './facts'
import type { Fact } from './types'

describe('normalizeSeparators', () => {
  it('removes spaces, dots and dashes', () => {
    expect(normalizeSeparators('0800 123 4567')).toBe('08001234567')
    expect(normalizeSeparators('84.00')).toBe('8400')
    expect(normalizeSeparators('2026-01-14')).toBe('20260114')
    expect(normalizeSeparators('GB12 NWBK 6016')).toBe('GB12NWBK6016')
  })
})

describe('digitRuns', () => {
  it('finds maximal digit runs after normalisation', () => {
    expect(digitRuns('Pay 84 euros by 2026-01-14')).toEqual(['84', '20260114'])
    expect(digitRuns('Room 12, 09:30')).toEqual(['12', '09', '30'])
    expect(digitRuns('no digits here')).toEqual([])
  })
})

describe('filterFactsByText', () => {
  const text = 'You must pay 84.00 euros by 14/01/2026. Call 0800 123 4567. Ref 1234567890.'
  it('keeps facts whose digits appear in the letter', () => {
    const facts: Fact[] = [
      { kind: 'amount', value: '84 euros', label: 'pay' },
      { kind: 'date', value: '2026-01-14', label: 'by' },
      { kind: 'phone', value: '0800 123 4567', label: 'call' },
      { kind: 'reference', value: '1234567890', label: 'ref' },
    ]
    expect(filterFactsByText(facts, text)).toHaveLength(4)
  })
  it('drops an invented number', () => {
    const facts: Fact[] = [{ kind: 'amount', value: '99 euros', label: 'pay' }]
    expect(filterFactsByText(facts, text)).toHaveLength(0)
  })
  it('keeps facts without digits (a place, a person)', () => {
    const facts: Fact[] = [
      { kind: 'place', value: 'Riverside Health Centre', label: 'where' },
      { kind: 'person', value: 'Anna Smith', label: 'who' },
    ]
    expect(filterFactsByText(facts, text)).toHaveLength(2)
  })
  it('keeps a date whose month is printed as a word', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2026-01-14', label: 'by' }]
    expect(filterFactsByText(facts, 'Pay by 14 January 2026.')).toHaveLength(1)
  })
  it('keeps a date whose day is printed without a leading zero', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2027-01-06', label: 'appointment' }]
    expect(filterFactsByText(facts, 'Wednesday 6 January 2027 at 09:30.')).toHaveLength(1)
  })
  it('drops a date whose day is not in the letter', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2026-01-99', label: 'by' }]
    expect(filterFactsByText(facts, 'Pay by 14 January 2026.')).toHaveLength(0)
  })
})

describe('allowedNumbers', () => {
  const facts: Fact[] = [
    { kind: 'amount', value: '84.00 euros', label: 'pay' },
    { kind: 'date', value: '2026-01-14', label: 'by' },
    { kind: 'time', value: '09:30', label: 'at' },
    { kind: 'phone', value: '0800 123 4567', label: 'call' },
  ]
  const allowed = allowedNumbers(facts)
  it('allows the whole-unit amount', () => {
    expect(unexplainedNumbers('Pay 84 euros', allowed)).toEqual([])
  })
  it('allows date parts a line may speak', () => {
    expect(unexplainedNumbers('Pay by Tuesday 14 January 2026', allowed)).toEqual([])
    expect(unexplainedNumbers('on 1 January', allowed)).toEqual([])
  })
  it('allows the unpadded hour', () => {
    expect(unexplainedNumbers('at 9:30', allowed)).toEqual([])
  })
  it('allows the phone written without spaces', () => {
    expect(unexplainedNumbers('call 08001234567', allowed)).toEqual([])
  })
  it('flags an invented number', () => {
    expect(unexplainedNumbers('Pay 99 euros', allowed)).toEqual(['99'])
  })
})
