import { formatDate, isOverdue, relativeHint, plainAmounts } from '@shared/dates'
import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { useState } from 'react'
import { Icon } from './icons'
import { Overlay } from './Overlay'

export interface PayDetails {
  preview?: boolean
  offerId?: string
  source?: string
  amount: string
  reference?: string
  iban?: string
  due?: string
  url?: string
}

function CopyRow({
  label,
  value,
  language,
}: {
  label: string
  value: string
  language: Language
}): React.ReactElement {
  const [copied, setCopied] = useState(false)
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="ps-copy-row">
      <span className="ps-copy-text">
        <span className="ps-copy-label">{label}</span>
        <span className="ps-copy-value">{value}</span>
      </span>
      <button
        type="button"
        className="ps-copy-btn ps-tap"
        data-copied={copied}
        onClick={() => void copy()}
      >
        <Icon name={copied ? 'check' : 'copy'} />
        {copied ? t(language, 'copied') : t(language, 'copy')}
      </button>
    </div>
  )
}

/**
 * The pay helper: amount huge, bank details with big Copy buttons, the due
 * date, and "Open the payment page" when the letter prints that link. The app never takes or
 * moves money: it shows what the letter asks for.
 */
export function PayOverlay({
  pay,
  language,
  onClose,
}: {
  pay: PayDetails
  language: Language
  onClose: () => void
}): React.ReactElement {
  const due = pay.due
  const overdue = due ? isOverdue(due) : false
  return (
    <Overlay title={t(language, 'pay')} language={language} onClose={onClose}>
      {pay.preview ? <p className="ps-notice">Example only. No payment will be sent.</p> : null}
      <p className="ps-pay-amount">{plainAmounts(pay.amount)}</p>
      {due ? (
        <p className="ps-pay-due" data-overdue={overdue}>
          {t(language, 'payBy')} {formatDate(due, language)}
          {relativeHint(due, language) ? ` · ${relativeHint(due, language)}` : ''}
        </p>
      ) : null}

      {pay.source ? (
        <details className="ps-offer">
          <summary className="ps-link ps-tap">{t(language, 'showLetter')}</summary>
          <blockquote className="ps-letter-words" dir="auto">
            {pay.source}
          </blockquote>
        </details>
      ) : null}
      {pay.iban || pay.reference ? (
        <>
          <h3 className="ps-section-label">{t(language, 'bankDetails')}</h3>
          {pay.iban ? <CopyRow label="IBAN" value={pay.iban} language={language} /> : null}
          {pay.reference ? (
            <CopyRow label={t(language, 'reference')} value={pay.reference} language={language} />
          ) : null}
        </>
      ) : null}

      <div className="ps-overlay-actions">
        {pay.url ? (
          <a
            className="ps-btn-primary ps-yellow"
            href={pay.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="bank" />
            {t(language, 'openPayPage')}
          </a>
        ) : null}
        <button type="button" className="ps-btn-secondary ps-tap" onClick={onClose}>
          {t(language, 'close')}
        </button>
      </div>
    </Overlay>
  )
}
