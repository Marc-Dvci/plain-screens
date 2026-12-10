import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { Overlay } from './Overlay'

/** The letter's own words, as they were read: the reader, or someone helping, can check the screens against them. */
export function LetterTextOverlay({
  text,
  language,
  onClose,
}: {
  text: string
  language: Language
  onClose: () => void
}): React.ReactElement {
  return (
    <Overlay title={t(language, 'theLetter')} language={language} onClose={onClose}>
      <p className="ps-secondary">{t(language, 'theLetterText')}</p>
      <p className="ps-letter-words" dir="auto">
        {text}
      </p>
    </Overlay>
  )
}
