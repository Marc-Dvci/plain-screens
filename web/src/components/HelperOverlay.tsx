import { formatDate } from '@shared/dates'
import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { useState } from 'react'
import { Icon } from './icons'
import { Overlay } from './Overlay'

/** Ask a helper: a short summary the reader can share with someone they trust. */
export function HelperOverlay({
  summary,
  language,
  onClose,
}: {
  summary: string
  language: Language
  onClose: () => void
}): React.ReactElement {
  // The model writes dates as YYYY-MM-DD; the helper reads them the way the screens show them.
  const text = summary.replace(/\d{4}-\d{2}-\d{2}/g, (iso) => formatDate(iso, language))
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const share = async (): Promise<void> => {
    try {
      await navigator.share({ text })
    } catch {
      // The reader cancelled the share sheet; nothing to do.
    }
  }
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Overlay title={t(language, 'askHelper')} language={language} onClose={onClose}>
      <p className="ps-secondary">{t(language, 'askHelperText')}</p>
      <p className="ps-helper-summary">{text}</p>
      <div className="ps-overlay-actions">
        {canShare ? (
          <button
            type="button"
            className="ps-btn-primary ps-yellow ps-tap"
            onClick={() => void share()}
          >
            <Icon name="share" />
            {t(language, 'share')}
          </button>
        ) : null}
        <button type="button" className="ps-btn-secondary ps-tap" onClick={() => void copy()}>
          <Icon name={copied ? 'check' : 'copy'} />
          {copied ? t(language, 'copied') : t(language, 'copySummary')}
        </button>
      </div>
    </Overlay>
  )
}
