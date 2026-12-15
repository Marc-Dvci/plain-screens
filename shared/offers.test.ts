import { describe, expect, it } from 'vitest'
import { printedDeadlines, printedOffers } from './offers'
import { printedDates } from './printed-dates'

const offers = (text: string): string[] => printedOffers(text).map((o) => `${o.amount} ${o.date}`)

describe('printedDates', () => {
  it.each([
    ['8 January 2027', '2027-01-08'],
    ['Friday, January 8, 2027', '2027-01-08'],
    ['1st March 2027', '2027-03-01'],
    ['08/01/2027', '2027-01-08'],
    ['2027-01-08', '2027-01-08'],
    ['le 1er mars 2027', '2027-03-01'],
    ['8 de enero de 2027', '2027-01-08'],
    ['8. Januar 2027', '2027-01-08'],
    ['8 stycznia 2027', '2027-01-08'],
    ['8 січня 2027', '2027-01-08'],
  ])('reads %j', (text, date) => {
    expect(printedDates(text).map((d) => d.date)).toEqual([date])
  })
  it('ignores impossible days and longer numbers', () => {
    expect(printedDates('31 February 2027, 99/99/2027, ref 12027-01-081')).toEqual([])
  })
})

describe('printedDeadlines', () => {
  it.each([
    'Pay by 8 January 2027.',
    'before Friday 8 January 2027',
    'Due date: 8 January 2027',
    'no later than 8 January 2027',
    'avant le vendredi 8 janvier 2027',
    'bis zum 8. Januar 2027',
    'antes del 8 de enero de 2027',
    'do 8 stycznia 2027',
    'до 8 січня 2027',
  ])('%j is a deadline', (text) => {
    expect(printedDeadlines(text)).toHaveLength(1)
  })
  it.each([
    'after 8 January 2027',
    'Date of issue: 8 January 2027',
    'our letter dated 8 January 2027',
    'From 8 January 2027 your rent will change',
    'Do not pay by 8 January 2027',
    'What you must do on Friday 8 January 2027',
  ])('%j is not', (text) => {
    expect(printedDeadlines(text)).toHaveLength(0)
  })
})

describe('printedOffers', () => {
  it.each([
    'Total amount due: 84 euros. Please pay by 8 January 2027.',
    'Amount due: 84 euros\nDue date: 8 January 2027',
    'Please pay 84 euros by 8 January 2027.',
    'Your payment of 84 euros is due on 8 January 2027.',
    'You owe 84 euros. Payment must reach us before 8 January 2027.',
    '84 euros, payable no later than 8 January 2027.',
    'If we receive your payment by 8 January 2027 we will accept 84 euros.',
    'Montant à payer : 84 euros avant le 8 janvier 2027.',
    'Bitte zahlen Sie 84 Euro bis zum 8. Januar 2027.',
    'Pague 84 euros antes del 8 de enero de 2027.',
  ])('reads the amount and its deadline in %j', (text) => {
    expect(offers(text)).toEqual(['EUR:8400 2027-01-08'])
  })

  it('gives each of two amounts its own deadline', () => {
    expect(
      offers('You can pay 70 euros by 6 January 2027 or 35 euros by 23 December 2026.').sort(),
    ).toEqual(['EUR:3500 2026-12-23', 'EUR:7000 2027-01-06'])
  })

  it('leaves the full price out of the reduced price deadline', () => {
    const letter = `The penalty is 70 euros. If we receive your payment by 23 December 2026 we will accept a
reduced amount of 35 euros. If you do nothing the penalty will rise to 105 euros after 6 January 2027.`
    expect(offers(letter)).toEqual(['EUR:3500 2026-12-23'])
  })

  it.each([
    'We offer you 1,250 euros in full settlement. Please sign and return the form by 15 January 2027.',
    'We will pay you 50 euros by 8 January 2027.',
    'Your refund of 84 euros will arrive by 8 January 2027.',
    'Sans réponse avant le 20 décembre 2026, le versement de votre aide de 287,40 euros sera suspendu.',
  ])('money for the reader is not a payment: %j', (text) => {
    expect(offers(text)).toEqual([])
  })
})
