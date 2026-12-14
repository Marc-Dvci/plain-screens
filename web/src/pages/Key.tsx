import { t } from '@shared/i18n'
import type { Language } from '@shared/types'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/icons'
import { ApiError, checkKey } from '../lib/api'
import { resetConfig } from '../lib/config'
import { errorText } from '../lib/errors'
import {
  forgetOwnKey,
  keyHeaders,
  loadOwnKey,
  ownKeyRemembered,
  saveOwnKey,
  service,
  SERVICES,
  type OwnKey,
  type ServiceId,
} from '../lib/ownKey'

type Status =
  | { kind: 'checking' }
  | { kind: 'saved' }
  | { kind: 'pick' }
  | { kind: 'forgotten' }
  | { kind: 'error'; message: string }

/**
 * "Your own model key": a visitor brings a key for a model service, checks it with one short call, and the app
 * reads their letters live with it. The key stays in the browser (lib/ownKey.ts).
 */
export function Key({ language }: { language: Language }): React.ReactElement {
  const saved = loadOwnKey()
  const [current, setCurrent] = useState<OwnKey | null>(saved)
  const [serviceId, setServiceId] = useState<ServiceId>(saved?.service ?? 'openui')
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? service('openui').baseUrl)
  const [model, setModel] = useState(saved?.model ?? service('openui').model)
  const [key, setKey] = useState(saved?.key ?? '')
  const [remember, setRemember] = useState(saved ? ownKeyRemembered() : false)
  const [models, setModels] = useState<string[]>([])
  const [status, setStatus] = useState<Status | null>(null)
  const chosen = service(serviceId)
  // The service's list, with the model in the field kept first when the list does not name it.
  const options = !model || models.includes(model) ? models : [model, ...models]

  const pickService = (id: ServiceId): void => {
    const next = service(id)
    setServiceId(id)
    setBaseUrl(next.baseUrl)
    setModel(next.model)
    setModels([])
    setStatus(null)
  }

  const check = async (): Promise<void> => {
    const value: OwnKey = {
      service: serviceId,
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      key: key.trim(),
    }
    if (!value.key || !value.baseUrl) return
    setStatus({ kind: 'checking' })
    try {
      const result = await checkKey(keyHeaders(value))
      setModels(result.models)
      if (result.ok) {
        saveOwnKey(value, remember)
        resetConfig()
        setCurrent(value)
        setStatus({ kind: 'saved' })
      } else if (!value.model) {
        setStatus({ kind: 'pick' })
      } else {
        setStatus({
          kind: 'error',
          message: errorText(language, new ApiError(result.reason ?? 'model-failed')),
        })
      }
    } catch (error) {
      setStatus({ kind: 'error', message: errorText(language, error) })
    }
  }

  const forget = (): void => {
    forgetOwnKey()
    resetConfig()
    setCurrent(null)
    setKey('')
    setStatus({ kind: 'forgotten' })
  }

  const message =
    status?.kind === 'checking'
      ? t(language, 'keyChecking')
      : status?.kind === 'saved'
        ? t(language, 'keySaved')
        : status?.kind === 'pick'
          ? t(language, 'keyPickModel')
          : status?.kind === 'forgotten'
            ? t(language, 'keyForgotten')
            : status?.kind === 'error'
              ? status.message
              : null

  // Once the key is saved, the way on sits beside the message that says so.
  const read = (
    <Link to="/read" className="ps-btn-primary ps-yellow">
      <Icon name="document" />
      {t(language, 'keyOpen')}
    </Link>
  )

  return (
    <div className="ps-page">
      <h1 className="ps-title" style={{ fontSize: 36 }}>
        {t(language, 'keyTitle')}
      </h1>
      <p className="ps-tagline">{t(language, 'keyLead')}</p>
      <p className="ps-notice">{t(language, 'keyPrivacy')}</p>

      {current ? (
        <div className="ps-key-current">
          <p>
            <Icon name="check" />
            {t(language, 'keyInUse', { model: current.model || service(current.service).name })}
          </p>
          <div className="ps-key-actions">
            {status?.kind === 'saved' ? null : read}
            <button type="button" className="ps-btn-secondary ps-tap" onClick={forget}>
              <Icon name="close" />
              {t(language, 'keyForget')}
            </button>
          </div>
        </div>
      ) : null}

      <form
        className="ps-key-form"
        onSubmit={(event) => {
          event.preventDefault()
          void check()
        }}
      >
        <div className="ps-field">
          <label htmlFor="key-service">{t(language, 'keyService')}</label>
          <select
            id="key-service"
            className="ps-select"
            value={serviceId}
            onChange={(event) => pickService(event.target.value as ServiceId)}
          >
            {SERVICES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        {serviceId === 'other' ? (
          <div className="ps-field">
            <label htmlFor="key-address">{t(language, 'keyAddress')}</label>
            <input
              id="key-address"
              className="ps-input"
              type="url"
              inputMode="url"
              required
              placeholder="https://…/v1"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          </div>
        ) : (
          <p className="ps-secondary ps-key-address">{baseUrl}</p>
        )}
        <div className="ps-field">
          <label htmlFor="key-value">{t(language, 'keyField')}</label>
          <input
            id="key-value"
            className="ps-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        </div>
        {chosen.keyPage ? (
          <a className="ps-link" href={chosen.keyPage} target="_blank" rel="noreferrer">
            {t(language, 'keyGet')}: {chosen.name}
          </a>
        ) : null}
        <div className="ps-field">
          <label htmlFor="key-model">{t(language, 'keyModel')}</label>
          {models.length > 0 ? (
            <select
              id="key-model"
              className="ps-select"
              value={model}
              onChange={(event) => setModel(event.target.value)}
            >
              <option value="" disabled>
                {t(language, 'keyPickModel')}
              </option>
              {options.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="key-model"
              className="ps-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={model}
              onChange={(event) => setModel(event.target.value)}
            />
          )}
        </div>
        <label className="ps-check-row">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          {t(language, 'keyRemember')}
        </label>
        <div role="status" aria-live="polite">
          {message ? (
            <p className={status?.kind === 'error' ? 'ps-notice ps-error' : 'ps-notice'}>
              {status?.kind === 'checking' ? <span className="ps-spinner" /> : null}
              {message}
            </p>
          ) : null}
        </div>
        {status?.kind === 'saved' ? read : null}
        <button
          type="submit"
          className={current ? 'ps-btn-secondary ps-tap' : 'ps-btn-primary ps-yellow'}
          disabled={status?.kind === 'checking' || !key.trim() || !baseUrl.trim()}
        >
          <Icon name="check" />
          {t(language, 'keyCheck')}
        </button>
      </form>

      <div style={{ marginTop: 32 }}>
        <Link to="/" className="ps-btn-secondary ps-tap">
          <Icon name="home" />
          {t(language, 'myLetters')}
        </Link>
      </div>
    </div>
  )
}
