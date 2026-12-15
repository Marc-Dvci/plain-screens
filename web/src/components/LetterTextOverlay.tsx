import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { useEffect, useRef } from 'react'
import { speakLines } from '../lib/speech'
import { Overlay } from './Overlay'

/** The letter's own words, as they were read: the reader, or someone helping, can check the screens against them. */
export function LetterTextOverlay({
  text,
  language,
  onClose,
  span,
  note,
}: {
  text: string
  language: Language
  onClose: () => void
  span?: { start: number; end: number }
  /** How the app got from the highlighted words to what the screen shows. */
  note?: string
}): React.ReactElement {
  const mark = useRef<HTMLElement>(null)
  // Once, when it opens: the reader can then scroll away from the highlight.
  useEffect(() => {
    mark.current?.scrollIntoView?.({ block: 'center' })
  }, [span?.start])
  return (
    <Overlay title={t(language, 'theLetter')} language={language} onClose={onClose}>
      <p className="ps-secondary">{t(language, 'theLetterText')}</p>
      {note ? <p className="ps-counted">{note}</p> : null}
      {span ? (
        <button
          type="button"
          className="ps-btn-secondary ps-tap"
          onClick={() =>
            speakLines(
              [text.slice(span.start, span.end), note ?? '']
                .filter(Boolean)
                .map((words) => ({ id: 'source', text: words })),
              language,
              () => {},
              () => {},
            )
          }
        >
          {t(language, 'readAloud')}
        </button>
      ) : null}
      <p className="ps-letter-words" dir="auto">
        {span ? (
          <>
            {text.slice(0, span.start)}
            <mark ref={mark}>{text.slice(span.start, span.end)}</mark>
            {text.slice(span.end)}
          </>
        ) : (
          text
        )}
      </p>
    </Overlay>
  )
}
