import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { Link } from 'react-router-dom'
import { Icon } from '../components/icons'

/** "How this works", in four plain steps, with the privacy note and the attribution. */
export function How({ language }: { language: Language }): React.ReactElement {
  const steps = ['howStep1', 'howStep2', 'howStep3', 'howStep4'] as const
  return (
    <div className="ps-page">
      <h1 className="ps-title" style={{ fontSize: 36 }}>
        {t(language, 'howThisWorks')}
      </h1>
      <div>
        {steps.map((key, index) => (
          <div className="ps-how-step" key={key}>
            <span className="ps-how-num" aria-hidden="true">
              {index + 1}
            </span>
            <p>{t(language, key)}</p>
          </div>
        ))}
      </div>
      <p className="ps-notice">{t(language, 'privacyNote')}</p>
      <p className="ps-attribution" style={{ marginTop: 24 }}>
        {t(language, 'attribution')}
      </p>
      <div style={{ marginTop: 32 }}>
        <Link to="/" className="ps-btn-secondary ps-tap">
          <Icon name="home" />
          {t(language, 'myLetters')}
        </Link>
      </div>
    </div>
  )
}
