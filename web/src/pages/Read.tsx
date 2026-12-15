import { localNotice, localCopy } from '../lib/local'
import { deleteLetter, savedExample, saveLetter } from '../lib/storage'
import { EXAMPLE_NAMES, type ExampleName, type Letter } from '@shared/types'
import { t } from '@shared/i18n'
import type { ExtractResult, Language } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/icons'
import { LanguageSelect } from '../components/LanguageSelect'
import { liveTransport } from '../lib/api'
import { loadConfig } from '../lib/config'
import { errorText, keyProblem } from '../lib/errors'
import { resizeImage } from '../lib/image'
import { newLetterId } from '../lib/storage'

const EXAMPLE_TITLES = {
  northfield: 'exampleEnergy',
  riverside: 'exampleHealth',
  hillcrest: 'exampleSchool',
  brookside: 'exampleParking',
} as const satisfies Record<ExampleName, string>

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
  const [consent, setConsent] = useState(false)
  const [custom, setCustom] = useState(false)
  const example = custom ? undefined : EXAMPLE_NAMES.find((n) => n === params.get('example'))
  const [paste, setPaste] = useState('')
  const [review, setReview] = useState<ExtractResult | null>(null)
  const [reviewText, setReviewText] = useState('')
  const [language, setLanguage] = useState<Language>(defaultLanguage)
  const [preview, setPreview] = useState<Preview>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The last failure is fixed on the Model key page. */
  const [keyFailed, setKeyFailed] = useState(false)
  const [demo, setDemo] = useState<boolean | null>(null)
  // The box takes a short notice without a model, a long letter with one; it says so when it is full.
  const pasteLimit = demo ? 3000 : 20000
  // The example was opened before: it goes on where the reader left it.
  const [saved, setSaved] = useState<Letter | undefined>()
  const objectUrl = useRef<string | null>(null)

  useEffect(() => {
    void loadConfig().then((config) => setDemo(config.demo))
  }, [])

  // An example letter arrives as its photographed PNG, so the photo path can be demonstrated.
  useEffect(() => {
    if (!example) return
    let alive = true
    void savedExample(example).then((letter) => {
      if (alive) setSaved(letter)
    })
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
    setCustom(true)
    setConsent(false)
    setPaste('')
    setReview(null)
    setBusy(true)
    let blob: Blob
    try {
      blob = await resizeImage(file)
    } catch {
      setPreview(null)
      setError(t(language, 'errorGeneric'))
      return
    } finally {
      setBusy(false)
    }
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    const url = URL.createObjectURL(blob)
    objectUrl.current = url
    setPreview({ kind: 'image', url, blob })
  }

  const saveLocal = async () => {
    const id = newLetterId()
    setBusy(true)
    try {
      await saveLetter(localNotice(paste, language, id))
      onLanguage(language)
      window.scrollTo({ top: 0 })
      navigate(`/letter/${id}`)
    } catch {
      setError(t(language, 'errorGeneric'))
      setBusy(false)
    }
  }

  const makeSimple = async (): Promise<void> => {
    setError(null)
    setKeyFailed(false)
    const id = newLetterId()
    if (demo === null || busy) return
    if (demo || example) {
      if (example) {
        if (saved) await deleteLetter(saved.id)
        window.scrollTo({ top: 0 })
        navigate(`/letter/${id}`, { state: { example, language: 'en' } })
      } else if (paste.trim()) {
        await saveLocal()
      }
      return
    }
    if (!preview || !consent) return
    setBusy(true)
    try {
      const extract: ExtractResult =
        review && reviewText === review.text
          ? review
          : await liveTransport.extract(
              review
                ? { text: reviewText, language }
                : preview.kind === 'image'
                  ? { image: preview.blob, language }
                  : { text: preview.text, language },
            )
      if (preview.kind === 'image' && !review) {
        setReview(extract)
        setReviewText(extract.text)
        setBusy(false)
        return
      }
      onLanguage(language)
      window.scrollTo({ top: 0 })
      navigate(`/letter/${id}`, { state: { extract, language } })
    } catch (failure) {
      setError(errorText(language, failure))
      setKeyFailed(keyProblem(failure))
      setBusy(false)
    }
  }

  return (
    <div className="ps-page">
      <h1 className="ps-title" style={{ fontSize: 36 }}>
        {t(language, example ? EXAMPLE_TITLES[example] : 'readALetter')}
      </h1>

      {example ? (
        <div className="ps-example-start">
          {language === 'en' ? null : <p className="ps-secondary">{localCopy(language)[4]}</p>}
          {saved ? (
            <button
              type="button"
              className="ps-btn-primary ps-yellow"
              onClick={() => navigate(`/letter/${saved.id}`)}
            >
              <Icon name="check" />
              {t(language, 'continueLetter')}
            </button>
          ) : null}
          <button
            type="button"
            className={saved ? 'ps-btn-secondary ps-tap' : 'ps-btn-primary ps-yellow'}
            onClick={() => void makeSimple()}
            disabled={busy || demo === null}
          >
            {saved ? null : <Icon name="check" />}
            {t(language, saved ? 'startAgain' : 'makeItSimple')}
          </button>
          {preview?.kind === 'image' ? (
            <div className="ps-preview">
              <img
                src={preview.url}
                alt={`${t(language, 'theLetter')}: ${t(language, EXAMPLE_TITLES[example])}`}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      {demo === true && !example ? (
        <>
          <p className="ps-notice">{localCopy(language)[1]}</p>
          <Link to="/key" className="ps-btn-secondary ps-tap ps-own-key">
            <Icon name="camera" />
            {t(language, 'useOwnKey')}
          </Link>
        </>
      ) : null}
      {demo === false ? (
        <>
          <p className="ps-notice">{localCopy(language)[5]}</p>
          <div className="ps-read-actions">
            <label className="ps-btn-primary ps-yellow ps-file-btn">
              <Icon name="camera" />
              {t(language, 'takePhoto')}
              <input
                type="file"
                disabled={busy}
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
                disabled={busy}
                accept="image/*"
                onChange={(event) => void chooseImage(event.target.files?.[0])}
              />
            </label>
          </div>
        </>
      ) : null}

      <label className="ps-secondary" htmlFor="paste" style={{ display: 'block', marginBottom: 8 }}>
        {t(language, 'pasteText')}
      </label>
      <textarea
        id="paste"
        maxLength={pasteLimit}
        value={paste}
        disabled={busy}
        className="ps-textarea"
        placeholder={t(language, 'pastePlaceholder')}
        onChange={(event) => {
          const text = event.target.value
          setCustom(true)
          setConsent(false)
          setReview(null)
          setPaste(text)
          setPreview(text.trim() ? { kind: 'text', text } : null)
        }}
      />
      {paste.length >= pasteLimit ? (
        <p className="ps-notice" role="status">
          {t(language, 'pasteFull')}
        </p>
      ) : null}

      {preview?.kind === 'image' && !example ? (
        <div className="ps-preview">
          <img src={preview.url} alt={t(language, 'readALetter')} />
        </div>
      ) : null}

      {review ? (
        <label>
          {localCopy(language)[5]}
          <textarea
            className="ps-textarea"
            value={reviewText}
            onChange={(event) => setReviewText(event.target.value)}
          />
        </label>
      ) : null}
      {example ? null : (
        <div style={{ margin: '24px 0' }}>
          <LanguageSelect
            value={language}
            onChange={setLanguage}
            language={language}
            id="read-language"
          />
        </div>
      )}

      {demo === false && !example ? (
        <label className="ps-check-row">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          {t(language, 'consent')}
        </label>
      ) : null}
      {error ? <p className="ps-notice ps-error">{error}</p> : null}
      {error && keyFailed ? (
        <Link to="/key" className="ps-link">
          {t(language, 'modelKey')}
        </Link>
      ) : null}

      {example ? null : (
        <button
          type="button"
          className="ps-btn-primary ps-yellow"
          onClick={() => void makeSimple()}
          disabled={
            busy ||
            demo === null ||
            !preview ||
            (!demo && !consent) ||
            (!!review && !reviewText.trim())
          }
        >
          {busy ? <span className="ps-spinner" /> : <Icon name="check" />}
          {busy
            ? t(language, 'loading')
            : demo
              ? t(language, 'readLocally')
              : t(language, 'makeItSimple')}
        </button>
      )}
      {demo === false && paste.trim() && paste.length <= 3000 ? (
        <button
          type="button"
          className="ps-btn-secondary ps-tap"
          disabled={busy}
          onClick={() => void saveLocal()}
        >
          {t(language, 'readLocally')}
        </button>
      ) : null}
    </div>
  )
}
