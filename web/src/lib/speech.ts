import type { Language } from '@shared/types'

/**
 * Read aloud with speechSynthesis in the screens language. The lines are
 * spoken as one utterance; boundary events report the character index, which
 * we map back to the line being read so it can be highlighted. Navigation
 * stops the speech.
 */

const SPEECH_LOCALES: Record<Language, string> = {
  en: 'en-GB',
  fr: 'fr-FR',
  es: 'es-ES',
  de: 'de-DE',
  ar: 'ar-SA',
  uk: 'uk-UA',
  pl: 'pl-PL',
  pt: 'pt-PT',
}

export interface SpeechLine {
  id: string
  text: string
}

export function speechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function stopSpeech(): void {
  if (speechAvailable()) window.speechSynthesis.cancel()
}

export function speakLines(
  lines: SpeechLine[],
  language: Language,
  onActive: (id: string | null) => void,
  onEnd: () => void,
): void {
  stopSpeech()
  const spoken = lines.filter((line) => line.text.trim().length > 0)
  if (!speechAvailable() || spoken.length === 0) {
    onEnd()
    return
  }

  const offsets: number[] = []
  let position = 0
  for (const line of spoken) {
    offsets.push(position)
    position += line.text.length + 1
  }
  const text = spoken.map((line) => line.text).join(' ')

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = SPEECH_LOCALES[language]
  utterance.rate = 0.9
  utterance.onboundary = (event) => {
    const index = event.charIndex ?? 0
    let active = 0
    for (let i = 0; i < offsets.length; i += 1) {
      if ((offsets[i] ?? 0) <= index) active = i
    }
    onActive(spoken[active]?.id ?? null)
  }
  utterance.onend = () => {
    onActive(null)
    onEnd()
  }
  utterance.onerror = () => {
    onActive(null)
    onEnd()
  }
  window.speechSynthesis.speak(utterance)
}
