/** A calendar file for @Remind: a local appointment or an all-day deadline, readable by every calendar app. */

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n?|\n/g, '\\n')
}

function compactDate(iso: string): string {
  return iso.replace(/-/g, '')
}

export function buildICS(
  date: string,
  title: string,
  uid: string,
  appointment?: { time: string; location?: string },
): string {
  const day = compactDate(date)
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  const end = compactDate(next.toISOString().slice(0, 10))
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Plain Screens//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${escapeText(uid)}`,
    `DTSTAMP:${stamp}`,
    ...(appointment && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(appointment.time)
      ? [
          `DTSTART:${day}T${appointment.time.replace(':', '')}00`,
          ...(appointment.location ? [`LOCATION:${escapeText(appointment.location)}`] : []),
        ]
      : [`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${end}`]),
    `SUMMARY:${escapeText(title)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}
