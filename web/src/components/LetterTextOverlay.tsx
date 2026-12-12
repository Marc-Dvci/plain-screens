import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { speakLines } from '../lib/speech'
import { Overlay } from './Overlay'

/** The letter's own words, as they were read: the reader, or someone helping, can check the screens against them. */
export function LetterTextOverlay({
  text,
  language,
  onClose,
  span,
}: {
  text: string
  language: Language
  onClose: () => void
  span?: { start: number; end: number }
}): React.ReactElement {
  return (
    <Overlay title={t(language, 'theLetter')} language={language} onClose={onClose}>
      <p className="ps-secondary">{t(language, 'theLetterText')}</p>
      {span ? (
        <button
          type="button"
          className="ps-btn-secondary ps-tap"
          onClick={() =>
            speakLines(
              [{ id: 'source', text: text.slice(span.start, span.end) }],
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
            <mark
              ref={(node) => {
                node?.scrollIntoView?.({ block: 'center' })
              }}
            >
              {text.slice(span.start, span.end)}
            </mark>
            {text.slice(span.end)}
          </>
        ) : (
          text
        )}
      </p>
    </Overlay>
  )
}
