import { describe, expect, it } from 'vitest'
import {
  allowedNumbers,
  evidence,
  digitRuns,
  filterFactsByText,
  linkInLetter,
  normalizeSeparators,
  printedIbans,
  quoteInText,
  unexplainedNumbers,
  validIban,
  wordNumbers,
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
  it('drops a number the letter does not print', () => {
    const facts: Fact[] = [{ kind: 'amount', value: '99 euros', label: 'pay' }]
    expect(filterFactsByText(facts, text)).toHaveLength(0)
  })
  it('drops unsupported places and people', () => {
    const facts: Fact[] = [
      { kind: 'place', value: 'Riverside Health Centre', label: 'where' },
      { kind: 'person', value: 'Anna Smith', label: 'who' },
    ]
    expect(filterFactsByText(facts, text)).toHaveLength(0)
  })
  describe('an address printed over four lines', () => {
    const letter =
      'To appeal, write to:\nParking Appeals Office\n12 Dock Road\nDublin 2\nD02 XY45\n\nInclude your notice number.'
    const copies = [
      'Parking Appeals Office, 12 Dock Road, Dublin 2, D02 XY45',
      'Parking Appeals Office 12 Dock Road Dublin 2 D02 XY45',
      'Parking Appeals Office\n12 Dock Road\nDublin 2\nD02 XY45',
    ]
    it.each(copies)('keeps it copied as %j', (value) => {
      const facts: Fact[] = [{ kind: 'place', value, label: 'Send your letter here' }]
      expect(filterFactsByText(facts, letter)).toHaveLength(1)
      const [span] = evidence({ kind: 'place', value }, letter)
      expect(letter.slice(span!.start, span!.end)).toBe(
        'Parking Appeals Office\n12 Dock Road\nDublin 2\nD02 XY45',
      )
    })
    it('keeps one printed with commas at the line ends', () => {
      const facts: Fact[] = [{ kind: 'place', value: copies[0]!, label: 'here' }]
      const commas = 'Write to:\nParking Appeals Office,\n12 Dock Road,\nDublin 2,\nD02 XY45.'
      expect(filterFactsByText(facts, commas)).toHaveLength(1)
    })
    it('still drops an address with a word the letter does not print', () => {
      const facts: Fact[] = [
        { kind: 'place', value: 'Parking Appeals Office, 14 Dock Road, Dublin 2', label: 'here' },
      ]
      expect(filterFactsByText(facts, letter)).toHaveLength(0)
    })
    it('does not join two paragraphs into one address', () => {
      const facts: Fact[] = [{ kind: 'place', value: 'D02 XY45 Include', label: 'here' }]
      expect(filterFactsByText(facts, letter)).toHaveLength(0)
    })
  })
  it('keeps a date whose month is printed as a word', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2026-01-14', label: 'by' }]
    expect(filterFactsByText(facts, 'Pay by 14 January 2026.')).toHaveLength(1)
  })
  it('keeps a date whose day is printed without a leading zero', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2027-01-06', label: 'appointment' }]
    expect(filterFactsByText(facts, 'Wednesday 6 January 2027 at 09:30.')).toHaveLength(1)
  })
  it('drops a date whose month is not in the letter', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2026-07-14', label: 'by' }]
    expect(filterFactsByText(facts, 'Pay by 14 January 2026.')).toHaveLength(0)
  })
  it('keeps a date printed as numbers', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2026-01-14', label: 'by' }]
    expect(filterFactsByText(facts, 'Pay by 14/01/2026.')).toHaveLength(1)
  })
  it('keeps a date with a month name in another language', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2026-01-14', label: 'by' }]
    expect(filterFactsByText(facts, 'Payer avant le 14 janvier 2026.')).toHaveLength(1)
  })
  it('keeps a duration the letter writes in words', () => {
    const facts: Fact[] = [{ kind: 'reference', value: 'about thirty minutes', label: 'how long' }]
    expect(
      filterFactsByText(facts, 'The appointment will last about thirty minutes.'),
    ).toHaveLength(1)
  })
  it('does not infer an omitted year from a different date', () => {
    const facts: Fact[] = [{ kind: 'date', value: '2027-01-06', label: 'appointment' }]
    const letter = 'Date: 7 December 2026. Come on Wednesday 6 January at 09:30.'
    expect(filterFactsByText(facts, letter)).toHaveLength(0)
  })
  it('drops part of a printed number offered as a number of its own', () => {
    const facts: Fact[] = [{ kind: 'reference', value: '917', label: 'part of the phone' }]
    expect(filterFactsByText(facts, 'Call 020 917 0199.')).toHaveLength(0)
  })
  it('never finds a number inside another number in the letter', () => {
    const facts: Fact[] = [{ kind: 'amount', value: '17 euros', label: 'pay' }]
    expect(filterFactsByText(facts, 'Call 020 917 0199.')).toHaveLength(0)
  })
  it('keeps an IBAN and a phone number printed with their spaces', () => {
    const facts: Fact[] = [
      { kind: 'reference', value: 'IE29 AIBK 9311 5212 3456 78', label: 'IBAN' },
      { kind: 'phone', value: '020 917 0199', label: 'call' },
    ]
    expect(
      filterFactsByText(facts, 'IBAN IE29 AIBK 9311 5212 3456 78. Call 020 917 0199.'),
    ).toHaveLength(2)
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
  it("does not allow a date's day or month alone: a date belongs in a date fact", () => {
    expect(unexplainedNumbers('Pay 1 euro', allowed)).toEqual(['1'])
    expect(unexplainedNumbers('Pay by 2026-01-14', allowed)).toEqual([])
  })
  it('never finds a number inside another number', () => {
    expect(
      unexplainedNumbers(
        'Pay 17 euros',
        allowedNumbers([{ kind: 'phone', value: '020 917 0199', label: 'call' }]),
      ),
    ).toEqual(['17'])
  })
  it('allows the unpadded hour', () => {
    expect(unexplainedNumbers('at 9:30', allowed)).toEqual([])
  })
  it('allows the phone written without spaces', () => {
    expect(unexplainedNumbers('call 08001234567', allowed)).toEqual([])
  })
  it('flags a number the letter does not print', () => {
    expect(unexplainedNumbers('Pay 99 euros', allowed)).toEqual(['99'])
  })
})

describe('wordNumbers', () => {
  it.each([
    ['about thirty minutes', ['30']],
    ['twenty-five days', ['25']],
    ['dix minutes', ['10']],
    ['dix-sept jours', ['17']],
    ['soixante et onze jours', ['60', '11']],
    ['soixante-dix euros', ['70']],
    ['soixante-et-onze jours', ['71']],
    ['quatre-vingts euros', ['80']],
    ['quatre-vingt-dix jours', ['90']],
    ['quatre-vingt-dix-neuf jours', ['99']],
    ['ثلاثون دقيقة', ['30']],
    ['ten-twelve', []],
    ['trzydzieści minut', ['30']],
    ['тридцять хвилин', ['30']],
    ['п’ять днів', ['5']],
    ['no numbers here', []],
  ])('reads %j as %j', (text, expected) => {
    expect(wordNumbers(text)).toEqual(expected)
  })

  it('lets a screen print in digits a number the letter writes in words', () => {
    const allowed = allowedNumbers([
      { kind: 'reference', value: 'about thirty minutes', label: 'how long' },
    ])
    expect(unexplainedNumbers('It takes about 30 minutes.', allowed)).toEqual([])
  })
})

describe('linkInLetter', () => {
  const letter =
    'Pay online at pay.northfield-energy.example or visit www.northfield-energy.example.'

  it('requires the literal path as well as the site', () => {
    expect(linkInLetter('https://pay.northfield-energy.example/bill', letter)).toBe(false)
    expect(linkInLetter('https://www.northfield-energy.example', letter)).toBe(true)
  })

  it('refuses a host the letter does not print, even a close one', () => {
    expect(linkInLetter('https://pay-northfield-energy.example', letter)).toBe(false)
    expect(linkInLetter('https://northfield-energy.example.evil.test', letter)).toBe(false)
    // A shorter site name hidden inside the letter's longer one is a different site.
    expect(linkInLetter('https://energy.example/pay', letter)).toBe(false)
    expect(linkInLetter('https://parking.example', 'www.brookside-parking.example')).toBe(false)
  })

  it('refuses anything that is not a web link', () => {
    expect(linkInLetter('file:///C:/bill.pdf', letter)).toBe(false)
    expect(linkInLetter('javascript:alert(1)', letter)).toBe(false)
    expect(linkInLetter('not a link', letter)).toBe(false)
  })
})

describe('validIban', () => {
  it('uses the check digits, so a misread digit is caught', () => {
    expect(validIban('IE29 AIBK 9311 5212 3456 78')).toBe(true)
    expect(validIban('IE29 AIBK 9311 5212 3456 79')).toBe(false)
    expect(validIban('IE29')).toBe(false)
  })
  it('finds the accounts a letter prints', () => {
    expect([...printedIbans('IBAN: IE29 AIBK 9311 5212 3456 78\nRef 12')]).toEqual([
      'IE29AIBK93115212345678',
    ])
  })
})

describe('quoteInText', () => {
  const letter = 'Do not pay if you intend to appeal; paying\ncloses the case. Thank you.'
  it('returns the words as the letter prints them', () => {
    expect(quoteInText('paying closes the case', letter)).toBe('paying closes the case')
  })
  it('refuses words the letter does not say', () => {
    expect(quoteInText('paying ends the case', letter)).toBeUndefined()
    expect(quoteInText('', letter)).toBeUndefined()
  })
})
