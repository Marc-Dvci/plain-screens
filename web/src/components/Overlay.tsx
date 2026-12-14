import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './icons'

/**
 * A full-screen dialog (not a card): white ground, one message. Traps focus,
 * closes on Escape, and returns focus to whatever opened it.
 */
export function Overlay({
  title,
  language,
  onClose,
  children,
}: {
  title: string
  language: Language
  onClose: () => void
  children: ReactNode
}): React.ReactElement {
  const root = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    // Focus without a scroll: an overlay may open on a place further down (LetterTextOverlay).
    close.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !root.current) return
      const focusable = root.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      if (focusable.length === 0) return
      const first = focusable[0]!
      const last = focusable[focusable.length - 1]!
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [onClose])

  return (
    <div
      className="ps-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="overlay-title"
      ref={root}
    >
      <div className="ps-overlay-inner">
        <div className="ps-overlay-head">
          <h2 id="overlay-title">{title}</h2>
          <button
            type="button"
            ref={close}
            className="ps-overlay-close ps-tap"
            onClick={onClose}
            aria-label={t(language, 'close')}
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
