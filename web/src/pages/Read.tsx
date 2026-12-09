import { t } from '@shared/i18n'
import type { ExtractResult, Language } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/icons'
import { LanguageSelect } from '../components/LanguageSelect'
import { liveTransport } from '../lib/api'
import { loadConfig } from '../lib/config'
import { resizeImage } from '../lib/image'
import { newLetterId } from '../lib/storage'

type Preview = { kind: 'image'; url: string; blob: Blob } | { kind: 'text'; text: string } | null

/** Read: take a photo, choose a file, or paste text; pick the screens language; make it simple. */
export function Read({
  language: defaultLanguage,
  onLanguage,
}: {
  language: Language
  onLanguage: (language: Language) => void
}): React.ReactElement {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const example = params.get('example')
  const [language, setLanguage] = useState<Language>(defaultLanguage)
  const [preview, setPreview] = useState<Preview>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [demo, setDemo] = useState(false)
  const objectUrl = useRef<string | null>(null)

  useEffect(() => {
    void loadConfig().then((config) => setDemo(config.demo))
  }, [])

  // An example letter arrives as its photographed PNG, so the photo path can be demonstrated.
  useEffect(() => {
    if (!example) return
    let alive = true
    void fetch(`/examples/${example}.png`)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (!alive || !blob) return
        const url = URL.createObjectURL(blob)
        objectUrl.current = url
        setPreview({ kind: 'image', url, blob })
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [example])

  useEffect(
    () => () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    },
    [],
  )

  const chooseImage = async (file: File | undefined): Promise<void> => {
    if (!file) return
    setError(null)
    if (file.size > 8 * 1024 * 1024) {
      setError(t(language, 'photoTooBig'))
      return
    }
    const blob = await resizeImage(file)
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    const url = URL.createObjectURL(blob)
    objectUrl.current = url
    setPreview({ kind: 'image', url, blob })
  }

  const makeSimple = async (): Promise<void> => {
    setError(null)
    const id = newLetterId()
    if (demo) {
      if (example) {
        window.scrollTo({ top: 0 })
        navigate(`/letter/${id}`, { state: { example, language } })
      } else {
        setError(t(language, 'demoNotice'))
      }
      return
    }
    if (!preview) return
    setBusy(true)
    try {
      const extract: ExtractResult = await liveTransport.extract(
        preview.kind === 'image'
          ? { image: preview.blob, language }
          : { text: preview.text, language },
      )
      onLanguage(language)
      window.scrollTo({ top: 0 })
      navigate(`/letter/${id}`, { state: { extract, language } })
    } catch {
      setError(t(language, 'errorGeneric'))
      setBusy(false)
    }
  }

  return (
    <div className="ps-page">
      <h1 className="ps-title" style={{ fontSize: 36 }}>
        {t(language, 'readALetter')}
      </h1>

      <div className="ps-read-actions">
        <label className="ps-btn-primary ps-yellow ps-file-btn">
          <Icon name="camera" />
          {t(language, 'takePhoto')}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => void chooseImage(event.target.files?.[0])}
          />
        </label>
        <label className="ps-btn-secondary ps-file-btn">
          <Icon name="document" />
          {t(language, 'chooseFile')}
          <input
            type="file"
            accept="image/*"
            onChange={(event) => void chooseImage(event.target.files?.[0])}
          />
        </label>
      </div>

      <label className="ps-secondary" htmlFor="paste" style={{ display: 'block', marginBottom: 8 }}>
        {t(language, 'pasteText')}
      </label>
      <textarea
        id="paste"
        className="ps-textarea"
        placeholder={t(language, 'pastePlaceholder')}
        onChange={(event) => {
          const text = event.target.value
          setPreview(text.trim() ? { kind: 'text', text } : null)
        }}
      />

      {preview?.kind === 'image' ? (
        <div className="ps-preview">
          <img src={preview.url} alt={t(language, 'readALetter')} />
        </div>
      ) : null}

      <div style={{ margin: '24px 0' }}>
        <LanguageSelect
          value={language}
          onChange={setLanguage}
          language={language}
          id="read-language"
        />
      </div>

      {error ? <p className="ps-notice ps-error">{error}</p> : null}
      {demo && !example ? <p className="ps-notice">{t(language, 'demoNotice')}</p> : null}

      <button
        type="button"
        className="ps-btn-primary ps-yellow"
        onClick={() => void makeSimple()}
        disabled={busy || (!preview && !example)}
      >
        {busy ? <span className="ps-spinner" /> : <Icon name="check" />}
        {busy ? t(language, 'loading') : t(language, 'makeItSimple')}
      </button>
    </div>
  )
}
