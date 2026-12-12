import { payment, reminder } from '@shared/tasks'
import { resumeAppeal } from '../lib/decision'
import { localCopy } from '../lib/local'
import { loadConfig } from '../lib/config'
import { formatDate, isOverdue, plainAmounts } from '@shared/dates'
import { t } from '@shared/i18n'
import { EXAMPLE_NAMES, type ExampleName, type Language, type Letter } from '@shared/types'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Footer } from '../components/Footer'
import { Icon, type IconName } from '../components/icons'
import { deleteLetter, listLetters } from '../lib/storage'

const KIND_ICON: Record<Letter['kind'], IconName> = {
  bill: 'energy',
  appointment: 'calendar',
  school: 'school',
  fine: 'parking',
  other: 'letter',
}

const EXAMPLE_META: Record<
  ExampleName,
  { icon: IconName; key: 'exampleEnergy' | 'exampleHealth' | 'exampleSchool' | 'exampleParking' }
> = {
  northfield: { icon: 'energy', key: 'exampleEnergy' },
  riverside: { icon: 'calendar', key: 'exampleHealth' },
  hillcrest: { icon: 'school', key: 'exampleSchool' },
  brookside: { icon: 'parking', key: 'exampleParking' },
}

function statusOf(letter: Letter): { text: string; overdue: boolean; done: boolean } {
  if (letter.done) return { text: t(letter.language, 'done'), overdue: false, done: true }
  if (letter.choice === 'appeal') {
    const ref = letter.facts.find(
      (f) => f.kind === 'reference' && /PCN number/i.test(f.label),
    )?.value
    return {
      text:
        'Continue your appeal' +
        (ref && letter.text?.includes(ref) ? ' ' + ref : '') +
        ' · ' +
        resumeAppeal(letter),
      overdue: false,
      done: false,
    }
  }
  if (letter.example === 'brookside' && letter.choice !== 'pay')
    return { text: 'Compare paying and appealing', overdue: false, done: false }
  const step = reminder(letter)
  if (step) {
    return {
      text: `${step.title} · ${formatDate(step.date, letter.language)}${step.appointment ? ' · ' + step.appointment.time : ''}`,
      overdue: isOverdue(step.date),
      done: false,
    }
  }
  const offer = payment(letter)
  const amount = offer?.amount,
    date = offer?.due
  if (amount && date) {
    return {
      text: t(letter.language, 'statusPay', {
        amount: plainAmounts(amount),
        date: formatDate(date, letter.language),
      }),
      overdue: isOverdue(date),
      done: false,
    }
  }
  return {
    text: t(letter.language, 'statusRead', { sender: letter.sender }),
    overdue: false,
    done: false,
  }
}

/** Home, "My letters": one plain line, one big yellow button, the reader's letters, the examples. */
export function Home({
  language,
  onLanguage,
}: {
  language: Language
  onLanguage: (language: Language) => void
}): React.ReactElement {
  const [demo, setDemo] = useState(true)
  const [letters, setLetters] = useState<Letter[]>([])
  // The letter whose removal is being confirmed, in the page itself rather than in a browser dialog.
  const [confirming, setConfirming] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void loadConfig().then((c) => {
      if (alive) setDemo(c.demo)
    })
    void listLetters().then((loaded) => {
      if (alive) setLetters(loaded)
    })
    return () => {
      alive = false
    }
  }, [])

  const start = (
    <>
      <p className="ps-tagline">
        {demo ? t(language, 'howStep3') + ' ' + localCopy(language)[4] : t(language, 'tagline')}
      </p>

      <div className="ps-home-cta">
        {demo ? (
          <Link to="/read?example=brookside" className="ps-btn-primary ps-yellow">
            <Icon name="parking" />
            {t(language, 'payOrAppeal')}
          </Link>
        ) : null}
        <Link to="/read" className={demo ? 'ps-btn-secondary ps-tap' : 'ps-btn-primary ps-yellow'}>
          <Icon name={demo ? 'document' : 'camera'} />
          {t(language, 'readALetter')}
        </Link>
      </div>
    </>
  )
  return (
    <div className="ps-page">
      <div className="ps-brand">
        <svg className="ps-brand-mark" viewBox="0 0 56 56" aria-hidden="true">
          <rect width="56" height="56" rx="12" fill="#0A2342" />
          <rect x="12" y="12" width="32" height="8" rx="2" fill="#FFCC00" />
          <rect x="12" y="24" width="32" height="8" rx="2" fill="#FFFFFF" />
          <rect x="12" y="36" width="20" height="8" rx="2" fill="#FFFFFF" />
        </svg>
        <h1>Plain Screens</h1>
      </div>
      {letters.length === 0 ? start : null}

      <h2 className="ps-section-label">{t(language, 'myLetters')}</h2>
      {letters.length === 0 ? (
        <p className="ps-empty">{t(language, 'noLetters')}</p>
      ) : (
        <div>
          {letters.map((letter) => {
            const status = statusOf(letter)
            const remove = async (): Promise<void> => {
              await deleteLetter(letter.id)
              setConfirming(null)
              setLetters((all) => all.filter((l) => l.id !== letter.id))
            }
            return (
              <div key={letter.id} className="ps-letter-item">
                <Link to={`/letter/${letter.id}`} className="ps-letter-row">
                  <Icon name={KIND_ICON[letter.kind]} />
                  <span className="ps-letter-text">
                    <span className="ps-letter-sender">{letter.sender}</span>
                    <span
                      className="ps-letter-status"
                      data-overdue={status.overdue}
                      data-done={status.done}
                    >
                      {status.text}
                    </span>
                  </span>
                  <Icon name="chevron-right" className="ps-letter-chevron" />
                </Link>
                <button
                  type="button"
                  className="ps-letter-remove ps-tap"
                  aria-label={`${t(language, 'remove')}: ${letter.sender}`}
                  aria-expanded={confirming === letter.id}
                  onClick={() => setConfirming(confirming === letter.id ? null : letter.id)}
                >
                  <Icon name="close" />
                </button>
                {confirming === letter.id ? (
                  <div
                    className="ps-letter-confirm"
                    role="group"
                    aria-label={t(language, 'remove')}
                  >
                    <p>{t(language, 'removeConfirm', { sender: letter.sender })}</p>
                    <div className="ps-letter-confirm-actions">
                      <button
                        type="button"
                        className="ps-btn-primary ps-tap"
                        onClick={() => void remove()}
                      >
                        {t(language, 'removeYes')}
                      </button>
                      <button
                        type="button"
                        className="ps-btn-secondary ps-tap"
                        autoFocus
                        onClick={() => setConfirming(null)}
                      >
                        {t(language, 'removeKeep')}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}

      {letters.length > 0 ? <div className="ps-new">{start}</div> : null}
      <h2 className="ps-section-label">{t(language, 'tryExample')}</h2>
      <div>
        {EXAMPLE_NAMES.map((name) => (
          <Link key={name} to={`/read?example=${name}`} className="ps-example-row">
            <Icon name={EXAMPLE_META[name].icon} />
            {t(language, EXAMPLE_META[name].key)}
          </Link>
        ))}
      </div>

      <Footer language={language} onLanguage={onLanguage} />
    </div>
  )
}
