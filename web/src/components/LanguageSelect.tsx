import { LANGUAGE_NAMES, LANGUAGES, type Language } from '@shared/types'
import { t } from '@shared/i18n'

/** The screens language, named in itself so the reader recognises it. */
export function LanguageSelect({
  value,
  onChange,
  language,
  id,
}: {
  value: Language
  onChange: (language: Language) => void
  language: Language
  id: string
}): React.ReactElement {
  return (
    <div className="ps-language">
      <label htmlFor={id}>{t(language, 'screensLanguage')}</label>
      <select
        id={id}
        className="ps-select"
        value={value}
        onChange={(event) => onChange(event.target.value as Language)}
      >
        {LANGUAGES.map((code) => (
          <option key={code} value={code} lang={code}>
            {LANGUAGE_NAMES[code]}
          </option>
        ))}
      </select>
    </div>
  )
}
