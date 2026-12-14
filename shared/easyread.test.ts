import { describe, expect, it } from 'vitest'
import {
  allCapsWords,
  checkEasyRead,
  countWords,
  dateInText,
  hasAbbreviation,
  relativeDay,
  sentenceCount,
} from './easyread'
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

  it('leaves the capitals of a printed reference, and still flags a shout beside it', () => {
    const withCode = [
      ...facts,
      { kind: 'reference' as const, value: 'HD 7730 4182', label: 'Notice number' },
    ]
    const caps = (words: string) =>
      checkEasyRead(
        program('').replace('Picture("pay")', `Picture("pay", "${words}")`),
        withCode,
        'en',
      ).filter((v) => v.code === 'all-caps')
    expect(caps('Parking fine HD 7730 4182')).toEqual([])
    expect(caps('PAY fine HD 7730 4182')).toHaveLength(1)
  })
  it('checks the label of a picture as reader-facing words', () => {
    const p = program('').replace('Picture("pay")', 'Picture("pay", "PAY NOW today")')
    const codes = checkEasyRead(p, facts, 'en').map((v) => v.code)
    expect(codes).toContain('all-caps')
    expect(codes).toContain('relative-day')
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

  it('flags two sentences on one line, as the line that must be split', () => {
    const p = program('').replace(
      'You must pay 84 euros.',
      'Appeal within 28 days. Do not pay yet.',
    )
    const violation = checkEasyRead(p, facts, 'en').find((v) => v.code === 'one-sentence')
    expect(violation?.statementId).toBe('l1')
  })

  it('flags two sentences in a choice question and in a checklist item', () => {
    const p = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay", [c1, k1])
c1 = Choice("Can you pay? Tell us.", ["Yes", "No"])
k1 = Checklist("Bring", ["Your letter. Your glasses."])`
    const ids = checkEasyRead(p, facts, 'en')
      .filter((v) => v.code === 'one-sentence')
      .map((v) => v.statementId)
    expect(ids).toEqual(['c1', 'k1'])
  })

  it('flags a date written inside a sentence, which the app cannot write for the reader', () => {
    const p = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay", [k1])
k1 = Checklist("Do these things", ["Pay 84 euros by 2026-01-14"])`
    const violation = checkEasyRead(p, facts, 'en').find((v) => v.code === 'date-format')
    expect(violation?.statementId).toBe('k1')
  })

  it('lets the helper summary carry a date, which the helper screen writes out', () => {
    const p = program('').replace(
      '@Pay("84 euros")',
      '@AskHelper("I must pay 84 euros by 2026-01-14.")',
    )
    expect(checkEasyRead(p, facts, 'en')).toEqual([])
  })

  it('flags "today" or "tomorrow" written by the model, in the screens language', () => {
    const en = program('').replace('You must pay 84 euros.', 'You have 28 days from today.')
    expect(checkEasyRead(en, facts, 'en').map((v) => v.code)).toContain('relative-day')
    const fr = program('').replace('You must pay 84 euros.', 'Payez avant demain.')
    expect(checkEasyRead(fr, facts, 'fr').map((v) => v.code)).toContain('relative-day')
  })
})

describe('sentenceCount', () => {
  it.each([
    ['You must pay 84 euros.', 1],
    ['Pay 84.00 euros at 09:30.', 1],
    ['Room 12, Ground Floor', 1],
    ['Appeal within 28 days. Do not pay yet.', 2],
    ['Can you come? Call us!', 2],
    ['هل تستطيع الحضور؟ اتصل بنا.', 2],
    ['', 0],
  ])('counts %j as %i', (text, expected) => {
    expect(sentenceCount(text)).toBe(expected)
  })
})

describe('relativeDay', () => {
  it.each([
    ['Call us today.', 'en', 'today'],
    ['Come back tomorrow.', 'en', 'tomorrow'],
    ["Appelez aujourd'hui.", 'fr', "aujourd'hui"],
    ['Bitte morgen zahlen.', 'de', 'morgen'],
    ['Zahlen Sie bis heute.', 'de', 'heute'],
    ['Zapłać jutro.', 'pl', 'jutro'],
    ['Venga mañana.', 'es', 'mañana'],
    ['Pague amanhã.', 'pt', 'amanhã'],
    ['Зателефонуйте сьогодні.', 'uk', 'сьогодні'],
    ['اتصل اليوم.', 'ar', 'اليوم'],
  ] as const)('finds the word in %j', (text, language, word) => {
    expect(relativeDay(text, language)).toBe(word)
  })

  it.each([
    ['Pay by the date on the letter.', 'en'],
    ['Todays and holidays are not the same word.', 'en'],
    ['Guten Morgen, bitte zahlen.', 'de'],
    ['Venga por la mañana.', 'es'],
    ['Llamamos esta mañana.', 'es'],
  ] as const)('passes %j', (text, language) => {
    expect(relativeDay(text, language)).toBeNull()
  })
})

describe('dateInText', () => {
  it.each([
    'Pay by 2027-01-08.',
    'Pay by 08/01/2027.',
    'Pay 30 euros by 24 December 2026.',
    'Come on December 24.',
    'Payez avant le 8 janvier.',
    'Pague antes del 8 de enero.',
    'Zahlen Sie bis 8. Januar.',
    'Zapłać do 8 stycznia.',
  ])('finds a date in %j', (text) => {
    expect(dateInText(text)).toBe(true)
  })

  it.each([
    'Pay by the date shown.',
    'You may pay 30 euros.',
    'Come ten minutes before 09:30.',
    'Room 12, Ground Floor',
  ])('finds none in %j', (text) => {
    expect(dateInText(text)).toBe(false)
  })
})

describe('buttons among the lines', () => {
  it('are counted and checked like the screen buttons', () => {
    const p = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay", [l1, b1, b2], [b3])
l1 = Line("You must pay 84 euros.")
b1 = BigButton("One", @Call("999", "Bank"))
b2 = BigButton("Two", @Done())
b3 = BigButton("Three", @Done())`
    const codes = checkEasyRead(p, facts, 'en').map((v) => v.code)
    expect(codes).toContain('too-many-buttons')
    expect(codes).toContain('number-not-in-letter')
  })
})
