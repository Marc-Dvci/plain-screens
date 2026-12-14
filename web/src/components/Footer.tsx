import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { Link } from 'react-router-dom'
import { LanguageSelect } from './LanguageSelect'

/** ARASAAC attribution, the screens language, "How this works" and the own model key. */
export function Footer({
  language,
  onLanguage,
}: {
  language: Language
  onLanguage: (language: Language) => void
}): React.ReactElement {
  return (
    <footer className="ps-footer">
      <div className="ps-footer-links">
        <Link to="/how" className="ps-link">
          {t(language, 'howThisWorks')}
        </Link>
        <Link to="/key" className="ps-link">
          {t(language, 'modelKey')}
        </Link>
      </div>
      <LanguageSelect
        value={language}
        onChange={onLanguage}
        language={language}
        id="footer-language"
      />
      <p className="ps-attribution">{t(language, 'attribution')}</p>
    </footer>
  )
}
