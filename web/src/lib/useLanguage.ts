import { LANGUAGES, type Language } from '@shared/types'
import { useCallback, useState } from 'react'

const KEY = 'plain-screens:language'

function readStored(): Language {
  try {
    const stored = localStorage.getItem(KEY)
    if (stored && (LANGUAGES as readonly string[]).includes(stored)) return stored as Language
  } catch {
    // Private mode may refuse storage; fall back to English.
  }
  return 'en'
}

/** The default screens language for new letters, remembered on the device. */
export function useDefaultLanguage(): [Language, (language: Language) => void] {
  const [language, setLanguage] = useState<Language>(readStored)
  const update = useCallback((next: Language) => {
    setLanguage(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Best effort.
    }
  }, [])
  return [language, update]
}
