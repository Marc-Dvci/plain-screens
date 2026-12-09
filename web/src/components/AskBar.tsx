import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { Icon } from './icons'

/** Minimal Web Speech recognition shape (the API is vendor-prefixed in browsers). */
interface RecognitionResult {
  0: { transcript: string }
  isFinal: boolean
}
interface RecognitionEvent {
  results: { length: number; [index: number]: RecognitionResult }
}
interface RecognitionLike {
  lang: string
  interimResults: boolean
  start(): void
  stop(): void
  onresult: ((event: RecognitionEvent) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
}
type RecognitionCtor = new () => RecognitionLike

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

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

/**
 * "Ask about this letter": one input, a microphone where the browser supports
 * recognition, and (in demo mode) the recorded questions as taps. Answers come
 * back as new screens appended after the current one.
 */
export function AskBar({
  language,
  onAsk,
  suggestions,
  disabled,
}: {
  language: Language
  onAsk: (question: string) => void
  suggestions?: string[]
  disabled?: boolean
}): React.ReactElement {
  const [value, setValue] = useState('')
  const [listening, setListening] = useState(false)
  const recognition = useRef<RecognitionLike | null>(null)
  const hasMic = recognitionCtor() !== null

  useEffect(() => () => recognition.current?.stop(), [])

  const submit = (question: string): void => {
    const trimmed = question.trim()
    if (!trimmed || disabled) return
    onAsk(trimmed)
    setValue('')
  }

  const listen = (): void => {
    const Ctor = recognitionCtor()
    if (!Ctor) return
    const rec = new Ctor()
    rec.lang = SPEECH_LOCALES[language]
    rec.interimResults = false
    rec.onresult = (event) => {
      const result = event.results[0]
      if (result?.isFinal) submit(result[0].transcript)
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recognition.current = rec
    setListening(true)
    rec.start()
  }

  return (
    <section className="ps-ask" aria-labelledby="ask-heading">
      <h2 id="ask-heading" className="ps-ask-heading">
        {t(language, 'askAbout')}
      </h2>
      {suggestions && suggestions.length > 0 ? (
        <div className="ps-ask-suggestion">
          <span className="ps-secondary" style={{ fontSize: 18 }}>
            {t(language, 'tryQuestion')}:
          </span>
          {suggestions.map((question) => (
            <button
              key={question}
              type="button"
              className="ps-chip"
              disabled={disabled}
              onClick={() => submit(question)}
            >
              {question}
            </button>
          ))}
        </div>
      ) : null}
      <div className="ps-askbar">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit(value)
          }}
        >
          <label className="ps-visually-hidden" htmlFor="ask-input">
            {t(language, 'askAbout')}
          </label>
          <input
            id="ask-input"
            className="ps-ask-input"
            type="text"
            value={value}
            placeholder={t(language, 'askPlaceholder')}
            onChange={(event) => setValue(event.target.value)}
            disabled={disabled}
            autoComplete="off"
          />
          {hasMic ? (
            <button
              type="button"
              className="ps-ask-btn ps-tap"
              data-listening={listening}
              onClick={listen}
              disabled={disabled}
              aria-label={t(language, 'listening')}
            >
              <Icon name="mic" />
            </button>
          ) : null}
          <button
            type="submit"
            className="ps-ask-btn ps-yellow ps-tap"
            disabled={disabled || value.trim().length === 0}
            aria-label={t(language, 'send')}
          >
            <Icon name="send" />
          </button>
        </form>
      </div>
    </section>
  )
}
