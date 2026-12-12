import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { payment, reminder, checkedPhone } from './tasks'
import {
  money,
  evidence,
  filterFactsByText,
  allowedNumbers,
  unexplainedNumbers,
  linkInLetter,
} from './facts'
import type { Recording, Letter } from './types'
import { choose } from '../web/src/lib/decision'
import { screenActions } from './actions'
import { checkEasyRead } from './easyread'

function read(example: string): Letter {
  const d = JSON.parse(
    readFileSync(resolve(__dirname, '../web/public/recordings', example + '.json'), 'utf8'),
  ) as Recording
  return {
    ...d.extract,
    example,
    program: d.finalProgram,
    id: 'test',
    done: false,
    createdAt: 0,
    checklist: {},
  }
}
const today = new Date(2026, 11, 12)
const bill = read('northfield')
const fine: Letter = { ...read('brookside'), choice: 'pay' }

describe('complete printed values', () => {
  it.each([
    ['84.50 euros', '84 euros'],
    ['84.00 euros', '8400 euros'],
    ['84.00 euros', '84 dollars'],
    ['284 euros', '84 euros'],
  ])('rejects %s misread as %s', (text, value) => {
    expect(evidence({ kind: 'amount', value }, text)).toEqual([])
    expect(
      unexplainedNumbers(value, allowedNumbers([{ kind: 'amount', value: text, label: 'Due' }])),
    ).not.toEqual([])
  })
  it('matches decimal commas and symbols while keeping minor units', () => {
    expect(money('€84,50')).toBe(money('84.50 euros'))
    expect(money('84.00 euros')).toBe('EUR:8400')
    expect(money('1,240.88 euros')).toBe('EUR:124088')
    expect(money('84.5.0 euros')).toBeNull()
  })
  it('keeps date components together and rejects incomplete dates', () => {
    expect(
      filterFactsByText(
        [{ kind: 'date', value: '2026-12-24', label: 'due' }],
        '10 December 2026, then 24 January 2027.',
      ),
    ).toEqual([])
    expect(evidence({ kind: 'date', value: '2027-01-24' }, '24 January')).toEqual([])
  })
  it('requires the full URL including the exact path and scheme', () => {
    const text = 'Visit https://test.example/pay.'
    expect(linkInLetter('https://test.example/pay', text)).toBe(true)
    for (const path of ['/pay2', '/pay?to=another', '/PAY', '/pay#other', '/'])
      expect(linkInLetter('https://test.example' + path, text)).toBe(false)
    expect(linkInLetter('http://test.example/pay', text)).toBe(false)
  })
  it('refuses an account number the model labels as a phone', () => {
    const phone = '1234567890'
    expect(
      checkedPhone(
        {
          ...bill,
          text: 'Account number: 1234567890',
          facts: [{ kind: 'phone', value: phone, label: 'Call' }],
        },
        phone,
      ),
    ).toBe(false)
  })
  it('requires a phone fact, rejecting account numbers and ambiguity', () => {
    expect(checkedPhone(bill, '020 914 5520')).toBe(true)
    expect(checkedPhone(bill, '1234567890')).toBe(false)
    expect(
      checkedPhone(
        {
          ...bill,
          facts: [...bill.facts, { kind: 'phone', label: 'Other', value: '020 123 0000' }],
        },
        '020 914 5520',
      ),
    ).toBe(false)
  })
})

describe('actions selected from the current screen', () => {
  it('ignores a detached statement and an action embedded in a string', () => {
    const p =
      'root = Screens([s])\ns = Screen(Picture("letter"), "Notice", [Line("@Pay(100)")])\nunused = BigButton("Pay", @Pay("84 euros"))'
    expect(screenActions(p)).toEqual([])
  })
  it('requires the same amount, currency, reference, destination and dated offer', () => {
    const good = payment(bill, today)!
    expect(good.id).toBeTruthy()
    expect(bill.text!.slice(good.spans.offer.start, good.spans.offer.end)).toContain(
      'Pay by 8 January 2027',
    )
    for (const [from, to] of [
      ['1234567890', '4471 8820'],
      ['IE29 AIBK', 'IE29 AAAA'],
      ['84.00 euros', '8400 euros'],
      ['2027-01-08', '2026-12-09'],
      ['energy.example', 'energy.example/other'],
    ] as const) {
      const changed = { ...bill, program: bill.program.replaceAll(from, to) }
      expect(changed.program).not.toEqual(bill.program)
      expect(payment(changed, today)).toBeUndefined()
    }
  })
  it('checks both sides of the discount and the end of the last day', () => {
    expect(payment(fine, new Date(2026, 11, 24, 23, 59))?.amount).toBe('30 euros')
    expect(payment(fine, new Date(2026, 11, 25))).toBeUndefined()
    for (const program of [
      fine.program.replace('@Pay("30', '@Pay("60'),
      fine.program.replaceAll('30 euros', '60 euros'),
    ]) {
      expect(payment({ ...fine, program }, today)).toBeUndefined()
      expect(
        checkEasyRead(program, fine.facts, 'en').some((v) => v.code === 'number-not-in-letter'),
      ).toBe(true)
    }
  })
  it('does not authorize payment on the other branches', () => {
    for (const choice of [undefined, 'help', 'appeal'] as const) {
      const record = choose(fine, choice)
      expect(screenActions(record.program).some((a) => a.name === 'Pay')).toBe(false)
      expect(payment(record, today)).toBeUndefined()
      expect(checkEasyRead(record.program, record.facts, 'en')).toEqual([])
    }
  })
  it('does not combine an appointment date with a room at the same hour on another day', () => {
    const clinic = read('riverside')
    const text =
      '6 January 2027 at 09:30\nRoom 2\n7 January 2027 at 09:30\nWhere\nRoom 12, Ground Floor, Riverside Health Centre'
    expect(reminder({ ...clinic, text })).toBeUndefined()
  })
  it('keeps clinic time, day and location together and leaves school deadlines untimed', () => {
    const clinic = read('riverside')
    expect(reminder(clinic)?.appointment?.time).toBe('09:30')
    expect(
      reminder({ ...clinic, program: clinic.program.replace('09:30', '09:31') }),
    ).toBeUndefined()
    expect(
      reminder({ ...clinic, program: clinic.program.replace('Room 12', 'Room 21') }),
    ).toBeUndefined()
    expect(reminder(read('hillcrest'))).toMatchObject({
      date: '2027-01-08',
      appointment: undefined,
    })
  })
})

describe('additional letters with known expected outcomes', () => {
  const text =
    'Bill reference: B-892\n12.75 euros\nTotal amount due\nPay by 23 March 2027\nPay online at https://library.example/fees'
  const record: Letter = {
    ...bill,
    text,
    example: undefined,
    deadlines: [{ date: '2027-03-23', label: 'Due' }],
    facts: [
      { kind: 'amount', value: '12.75 euros', label: 'Total' },
      { kind: 'reference', value: 'B-892', label: 'Bill reference' },
      { kind: 'date', value: '2027-03-23', label: 'Pay by' },
    ],
    program:
      'root = Screens([s])\ns = Screen(Picture("pay"),"Library fee",[a,d],[b])\na = Fact("amount","12.75 euros","Amount")\nd = Fact("date","2027-03-23","Due")\nb = BigButton("Details",@Pay("12.75 euros","B-892","","https://library.example/fees","2027-03-23"))',
  }
  it('does not open a payment for a zero balance', () => {
    const zero = JSON.parse(JSON.stringify(record).replaceAll('12.75 euros', '0 euros')) as Letter
    expect(payment(zero, today)).toBeUndefined()
  })
  it('allows the library fee with cents', () =>
    expect(payment(record, today)?.amount).toBe('12.75 euros'))
  it.each([
    text + '\nBill reference: B-567',
    text + '\nPay by 24 March 2027',
    text + '\n21.50 euros due by 25 March 2027',
    text + '\nPay online at https://library.example/new-fees',
    text.replace('B-892', 'B-892-X'),
    text.replace('Pay by', 'Do not pay by'),
  ])('defers when extraction omitted a conflict or cut a reference short %#', (other) => {
    expect(payment({ ...record, text: other }, today)).toBeUndefined()
  })
  it.each([
    text + '\nNo payment is required.',
    text + '\nCorrection. Please disregard this bill.',
    text.replace('B-892', 'B-89?'),
    text.replace('12.75', '12.57'),
    text.replace('23 March 2027', '23 May 2027'),
    text.replace('/fees', '/pay'),
  ])('defers on incomplete or conflicting evidence %#', (other) => {
    expect(payment({ ...record, text: other }, today)).toBeUndefined()
  })
})
