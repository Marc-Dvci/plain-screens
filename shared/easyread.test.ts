import { describe, expect, it } from 'vitest'
import { allCapsWords, checkEasyRead, countWords, hasAbbreviation } from './easyread'
import { EXAMPLE_FACTS, EXAMPLE_PROGRAMS } from './prompts'
import type { Fact } from './types'

const facts: Fact[] = [
  { kind: 'amount', value: '84 euros', label: 'You must pay' },
  { kind: 'date', value: '2026-01-14', label: 'Pay by' },
]

function program(mutate: string): string {
  return `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay the bill", [l1], [b1])
l1 = Line("You must pay 84 euros.")
b1 = BigButton("Pay now", @Pay("84 euros"))
${mutate}`
}

describe('countWords', () => {
  it('counts space-separated words', () => {
    expect(countWords('You must pay 84 euros.', 'en')).toBe(5)
    expect(countWords('  ', 'en')).toBe(0)
  })
  it('counts characters / 2 for spaceless scripts', () => {
    expect(countWords('你好世界你好', 'en')).toBe(3)
  })
  it('counts Arabic words by spaces', () => {
    expect(countWords('ادفع أربعة وثمانون يورو', 'ar')).toBe(4)
  })
})

describe('hasAbbreviation', () => {
  it('flags dotted abbreviations and initials', () => {
    expect(hasAbbreviation('Call Dr. Smith')).toBe(true)
    expect(hasAbbreviation('See e.g. the bill')).toBe(true)
    expect(hasAbbreviation('J. Smith')).toBe(true)
    expect(hasAbbreviation('Pay by Tuesday')).toBe(false)
  })
})

describe('allCapsWords', () => {
  it('finds words written in capitals', () => {
    expect(allCapsWords('Pay NOW please')).toEqual(['NOW'])
    expect(allCapsWords('I am fine')).toEqual([])
    expect(allCapsWords('ADRESSEZ-VOUS')).toEqual(['ADRESSEZ-VOUS'])
  })
  it('treats postal codes and PO Box as data, not shouting', () => {
    expect(allCapsWords('Send it to PO Box 4471, Brookside BK2 9LM.')).toEqual([])
  })
})

describe('checkEasyRead on the examples', () => {
  for (const key of ['energy', 'appointment', 'school'] as const) {
    it(`finds no violations in the ${key} example`, () => {
      expect(checkEasyRead(EXAMPLE_PROGRAMS[key], EXAMPLE_FACTS[key], 'en')).toEqual([])
    })
  }
})

describe('checkEasyRead violations', () => {
  it('passes a clean screen', () => {
    expect(checkEasyRead(program(''), facts, 'en')).toEqual([])
  })

  it('flags a long sentence', () => {
    const p = program('').replace(
      'You must pay 84 euros.',
      'You must pay the sum of 84 euros before the date that is printed on the first screen of this letter.',
    )
    const codes = checkEasyRead(p, facts, 'en').map((v) => v.code)
    expect(codes).toContain('line-too-long')
  })

  it('flags a long title', () => {
    const p = program('').replace('"Pay the bill"', '"Pay the bill for your energy now"')
    expect(checkEasyRead(p, facts, 'en').map((v) => v.code)).toContain('title-too-long')
  })

  it('flags too many lines', () => {
    const p = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay", [l1, l2, l3, l4, l5, l6])
l1 = Line("One.")
l2 = Line("Two.")
l3 = Line("Three.")
l4 = Line("Four.")
l5 = Line("Five.")
l6 = Line("Six.")`
    expect(checkEasyRead(p, facts, 'en').map((v) => v.code)).toContain('too-many-lines')
  })

  it('flags a screen whose picture has no keyword', () => {
    const p = program('').replace('Picture("pay")', 'Picture("")')
    expect(checkEasyRead(p, facts, 'en').map((v) => v.code)).toContain('missing-picture')
  })

  it('flags too many choices', () => {
    const p = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay", [c1])
c1 = Choice("Need help?", ["a", "b", "c", "d"])`
    expect(checkEasyRead(p, facts, 'en').map((v) => v.code)).toContain('too-many-choices')
  })

  it('flags too many buttons', () => {
    const p = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay", [l1], [b1, b2, b3])
l1 = Line("You must pay 84 euros.")
b1 = BigButton("One", @Done())
b2 = BigButton("Two", @Done())
b3 = BigButton("Three", @Done())`
    expect(checkEasyRead(p, facts, 'en').map((v) => v.code)).toContain('too-many-buttons')
  })

  it('flags an abbreviation', () => {
    const p = program('').replace('You must pay 84 euros.', 'Call Dr. Smith about the bill.')
    expect(checkEasyRead(p, facts, 'en').map((v) => v.code)).toContain('abbreviation')
  })

  it('flags an all-caps word', () => {
    const p = program('').replace('You must pay 84 euros.', 'Pay NOW please.')
    expect(checkEasyRead(p, facts, 'en').map((v) => v.code)).toContain('all-caps')
  })

  it('flags a number that is not in the letter', () => {
    const p = program('').replace('@Pay("84 euros")', '@Pay("99 euros")')
    const violations = checkEasyRead(p, facts, 'en')
    expect(violations.map((v) => v.code)).toContain('number-not-in-letter')
  })

  it('flags a date that is not YYYY-MM-DD', () => {
    const p = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay", [f1])
f1 = Fact("date", "14/01/2026", "Pay by")`
    const codes = checkEasyRead(p, facts, 'en').map((v) => v.code)
    expect(codes).toContain('date-format')
    expect(codes).not.toContain('number-not-in-letter')
  })

  it('checks numbers inside a Call action', () => {
    const p = program('').replace('@Pay("84 euros")', '@Call("999", "The bank")')
    expect(checkEasyRead(p, facts, 'en').map((v) => v.code)).toContain('number-not-in-letter')
  })

  it('reports the statement id of the breach', () => {
    const p = program('').replace('You must pay 84 euros.', 'Pay NOW please.')
    const violation = checkEasyRead(p, facts, 'en').find((v) => v.code === 'all-caps')
    expect(violation?.statementId).toBe('l1')
  })
})
