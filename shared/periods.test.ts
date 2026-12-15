import { describe, expect, it } from 'vitest'
import { lastDay, periodEnds } from './periods'

const days = (text: string): string[] => periodEnds(text).map((end) => end.date)
const notice = (sentence: string): string => `Date of issue: 10 December 2026\n\n${sentence}`

describe('periodEnds', () => {
  it.each([
    ['You can appeal within 28 days of the date of issue of this notice.', '2027-01-07'],
    ['You have 28 days from the date of this letter to appeal.', '2027-01-07'],
    ['Write to us within twenty-eight days of the date of this notice.', '2027-01-07'],
    ['Pay within 30 calendar days of the date of this invoice.', '2027-01-09'],
    ['Reply within 2 weeks of the date of this letter.', '2026-12-24'],
    ['Ask us to look again within one month of the date on this letter.', '2027-01-10'],
    ['We must receive your form within 14 days of the date of this letter.', '2026-12-24'],
    // "beginning with" counts the first day: the period ends one day earlier.
    ['Appeal within 28 days beginning with the date of this notice.', '2027-01-06'],
  ])('counts the last day of %j', (sentence, date) => {
    expect(days(notice(sentence))).toEqual([date])
  })

  it.each([
    [
      'Lille, le 7 décembre 2026\n\nVous pouvez contester dans un délai de 30 jours à compter de la date de ce courrier.',
      '2027-01-06',
    ],
    [
      "Date d'émission : 7 décembre 2026\n\nVous avez trente jours à partir de la date d'émission pour payer.",
      '2027-01-06',
    ],
    [
      'Rechnungsdatum: 7.12.2026\n\nBitte zahlen Sie innerhalb von 14 Tagen ab Rechnungsdatum.',
      '2026-12-21',
    ],
    [
      'Fecha de emisión: 7 de diciembre de 2026\n\nPuede recurrir en 15 días desde la fecha de emisión.',
      '2026-12-22',
    ],
    [
      'Data de emissão: 7 de dezembro de 2026\n\nPode recorrer em 15 dias a contar da data de emissão.',
      '2026-12-22',
    ],
  ])('counts in the language of the letter: %j', (text, date) => {
    expect(days(text)).toEqual([date])
  })

  it.each([
    'You can appeal within 28 days.',
    'You can appeal within 28 days of receiving this notice.',
    'You can appeal within 28 working days of the date of this notice.',
    'You can appeal within 28 days of the date of delivery.',
    'We will write to you within 28 days of the date of this letter.',
    'If you appeal, we will reply within 28 days of the date of this letter.',
    'We will send you a decision within 28 days of the date of this letter.',
  ])('leaves %j as the letter prints it', (sentence) => {
    expect(days(notice(sentence))).toEqual([])
  })

  it('counts nothing when the letter prints no date of its own, or two', () => {
    const sentence = 'You can appeal within 28 days of the date of issue.'
    expect(days(sentence)).toEqual([])
    expect(days(`Due date: 8 January 2027\n${sentence}`)).toEqual([])
    expect(days(`Issue date: 9 December 2026\n${notice(sentence)}`)).toEqual([])
  })

  it('counts nothing when the letter itself counts another way', () => {
    const own = 'Pay within 14 days of the date of issue (that is, by 24 December 2026).'
    const appeal = '\nYou can appeal within 28 days of the date of issue.'
    expect(days(notice(own + appeal))).toEqual(['2026-12-24', '2027-01-07'])
    expect(days(notice(own.replace('24 December', '23 December') + appeal))).toEqual([])
  })

  it('keeps the words the day comes from, and the day it is counted from', () => {
    const text = notice('You can appeal within 28 days of the date of issue.')
    const end = lastDay(text, '2027-01-07')!
    expect(end.from).toBe('2026-12-10')
    expect(text.slice(end.start, end.end)).toBe(end.sentence)
    expect(end.sentence).toBe('You can appeal within 28 days of the date of issue')
    expect(lastDay(text, '2027-01-08')).toBeUndefined()
  })

  it('ends a month on a day that exists', () => {
    expect(days('Date: 31 January 2027\nPay within one month of the date of this letter.')).toEqual(
      ['2027-02-28'],
    )
  })
})
