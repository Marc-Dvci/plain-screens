import { describe, expect, it } from 'vitest'
import { buildICS } from './ics'

it('uses the time printed at the venue and escapes location punctuation', () => {
  const value = buildICS('2027-01-06', 'Clinic', 'visit', {
    time: '09:30',
    location: 'Room 12, Clinic',
  })
  expect(value).toContain('DTSTART:20270106T093000\r\n')
  expect(value).toContain('LOCATION:Room 12\\, Clinic')
  expect(value).not.toContain('VALUE=DATE')
})

describe('buildICS', () => {
  it('writes an all-day event', () => {
    const ics = buildICS('2026-01-14', 'Pay the energy bill', 'letter-1')
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('DTSTART;VALUE=DATE:20260114')
    expect(ics).toContain('DTEND;VALUE=DATE:20260115')
    expect(ics).toContain('SUMMARY:Pay the energy bill')
    expect(ics).toContain('UID:letter-1')
    expect(ics).toContain('END:VCALENDAR')
    expect(ics.split('\r\n').length).toBeGreaterThan(8)
  })
  it('escapes commas and semicolons', () => {
    const ics = buildICS('2026-01-14', 'Pay, then call; ask', 'x')
    expect(ics).toContain('SUMMARY:Pay\\, then call\\; ask')
  })
})
