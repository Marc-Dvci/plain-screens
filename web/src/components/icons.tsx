import type { JSX } from 'react'

/**
 * Chrome pictograms in the Wayfinding spirit: geometric, bold, one colour.
 * These are the app's own signs (camera, arrows, speaker); the content
 * pictograms come from ARASAAC. Drawn on a 24×24 grid, currentColor.
 */
export type IconName =
  | 'camera'
  | 'arrow-left'
  | 'arrow-right'
  | 'speaker'
  | 'stop'
  | 'mic'
  | 'send'
  | 'copy'
  | 'bank'
  | 'phone'
  | 'calendar'
  | 'check'
  | 'person'
  | 'question'
  | 'home'
  | 'energy'
  | 'school'
  | 'parking'
  | 'letter'
  | 'chevron-right'
  | 'close'
  | 'share'
  | 'warning'
  | 'clock'
  | 'document'

const PATHS: Record<IconName, JSX.Element> = {
  camera: (
    <>
      <path d="M3 8h4l2-2h6l2 2h4v11H3z" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="13" r="4" fill="currentColor" />
    </>
  ),
  'arrow-left': (
    <path
      d="M11 5l-7 7 7 7M4 12h16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  'arrow-right': (
    <path
      d="M13 5l7 7-7 7M20 12H4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  speaker: (
    <>
      <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
      <path
        d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />,
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path
        d="M5 11a7 7 0 0014 0M12 18v3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  send: <path d="M3 11l18-8-8 18-2-8z" fill="currentColor" />,
  copy: (
    <>
      <rect
        x="8"
        y="8"
        width="12"
        height="12"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M4 16V5a1 1 0 011-1h11" fill="none" stroke="currentColor" strokeWidth="2" />
    </>
  ),
  bank: (
    <>
      <path d="M3 9l9-5 9 5z" fill="currentColor" />
      <path
        d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  phone: (
    <path
      d="M5 3h4l2 5-3 2a12 12 0 006 6l2-3 5 2v4a2 2 0 01-2 2A17 17 0 013 5a2 2 0 012-2z"
      fill="currentColor"
    />
  ),
  calendar: (
    <>
      <rect
        x="3"
        y="5"
        width="18"
        height="16"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M3 10h18M8 3v4M16 3v4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="7" y="13" width="4" height="4" fill="currentColor" />
    </>
  ),
  check: (
    <path
      d="M4 12l5 5L20 6"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  person: (
    <>
      <circle cx="12" cy="7" r="4" fill="currentColor" />
      <path d="M4 21c0-5 4-8 8-8s8 3 8 8z" fill="currentColor" />
    </>
  ),
  question: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="17" r="1.3" fill="currentColor" />
    </>
  ),
  home: <path d="M4 11l8-7 8 7v9h-6v-6h-4v6H4z" fill="currentColor" />,
  energy: <path d="M13 2L4 14h6l-1 8 9-12h-6z" fill="currentColor" />,
  school: (
    <>
      <path d="M12 3l9 4-9 4-9-4z" fill="currentColor" />
      <path d="M6 10v6c0 2 3 3 6 3s6-1 6-3v-6" fill="none" stroke="currentColor" strokeWidth="2" />
    </>
  ),
  parking: (
    <>
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M9 17V7h4a3 3 0 010 6H9"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  letter: (
    <>
      <rect
        x="3"
        y="5"
        width="18"
        height="14"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M3 7l9 6 9-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  'chevron-right': (
    <path
      d="M9 5l7 7-7 7"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  close: (
    <path
      d="M6 6l12 12M18 6L6 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
  ),
  share: (
    <>
      <circle cx="6" cy="12" r="3" fill="currentColor" />
      <circle cx="18" cy="6" r="3" fill="currentColor" />
      <circle cx="18" cy="18" r="3" fill="currentColor" />
      <path d="M8.5 10.5l7-3M8.5 13.5l7 3" fill="none" stroke="currentColor" strokeWidth="2" />
    </>
  ),
  warning: (
    <>
      <path
        d="M12 3l10 18H2z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M12 9v5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="17.5" r="1.3" fill="currentColor" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 7v5l3 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  document: (
    <>
      <path
        d="M6 3h8l4 4v14H6z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M9 12h6M9 16h6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
}

export function Icon({ name, className }: { name: IconName; className?: string }): JSX.Element {
  return (
    <svg
      className={className ?? 'ps-icon'}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
