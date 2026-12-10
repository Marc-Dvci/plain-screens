import { Renderer, type LibraryActionEvent } from '@openuidev/react-lang'
import type { ParseResult } from '@openuidev/lang-core'
import { buildICS } from '@shared/ics'
import { formatDate, plainAmounts, primaryAmount, primaryDate, relativeHint } from '@shared/dates'
import { checkEasyRead } from '@shared/easyread'
import { linkInLetter } from '@shared/facts'
import { t } from '@shared/i18n'
import { notUnderstandQuestion } from '@shared/prompts'
import type { ExtractResult, Language, Letter as LetterRecord, Violation } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { AskBar } from '../components/AskBar'
import { HelperOverlay } from '../components/HelperOverlay'
import { LetterTextOverlay } from '../components/LetterTextOverlay'
import { Icon } from '../components/icons'
import { PayOverlay, type PayDetails } from '../components/PayOverlay'
import { library, LetterContext } from '../library'
import { liveTransport } from '../lib/api'
import { loadConfig } from '../lib/config'
import {
  createDemoTransport,
  DemoQuestionError,
  kindQuestions,
  loadRecording,
  suggestedQuestions,
} from '../lib/demo'
import {
  appendAnswerScreens,
  completeStatements,
  dropStatements,
  mergeRepair,
  repairMessage,
  screenCount,
  unreadableDateFacts,
} from '../lib/pipeline'
import { speakLines, stopSpeech, type SpeechLine } from '../lib/speech'
import { loadLetter, saveLetter } from '../lib/storage'
import type { Transport } from '../lib/transport'

type Status = {
  kind: 'writing' | 'fixing' | 'repaired' | 'info' | 'error'
  message?: string
} | null
type OverlayState =
  { type: 'pay'; pay: PayDetails } | { type: 'helper'; summary: string } | { type: 'letter' } | null
interface NavState {
  extract?: ExtractResult
  example?: string
  language?: Language
}

const MAX_REPAIR_ROUNDS = 2

/** When the work is done, what the reader was told about it stays: what a repair fixed, or what was left out. */
const keepNotice = (prev: Status): Status =>
  prev?.kind === 'repaired' || prev?.kind === 'info' ? prev : null

/** Screens: one idea per screen, streamed, checked, repaired, with actions and read aloud. */
export function Letter(): React.ReactElement {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const navState = (location.state ?? null) as NavState | null

  const [letter, setLetter] = useState<LetterRecord | null>(null)
  const [response, setResponse] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [parseResult, setParseResult] = useState<ParseResult | null>(null)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [checklist, setChecklist] = useState<Record<string, boolean[]>>({})
  const [activeLineId, setActiveLineId] = useState<string | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const [status, setStatus] = useState<Status>(null)
  const [overlay, setOverlay] = useState<OverlayState>(null)
  const [done, setDone] = useState(false)
  const [ready, setReady] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])

  // Refs mirror the state the async pipeline reads, so loops never see a stale closure.
  const letterRef = useRef<LetterRecord | null>(null)
  const extractRef = useRef<ExtractResult | null>(null)
  const responseRef = useRef('')
  const indexRef = useRef(0)
  const streamingRef = useRef(false)
  const checklistRef = useRef<Record<string, boolean[]>>({})
  const transportRef = useRef<Transport | null>(null)

  const setResponseBoth = useCallback((text: string) => {
    responseRef.current = text
    setResponse(text)
  }, [])
  const setIndexBoth = useCallback((index: number) => {
    // A new screen starts at its top, like turning a page, and focus moves to its title for screen readers.
    const turned = index !== indexRef.current
    if (turned) window.scrollTo({ top: 0 })
    indexRef.current = index
    setCurrentIndex(index)
    if (turned) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('.ps-title')?.focus({ preventScroll: true }),
      )
    }
  }, [])
  // What "Try again" repeats after a question fails.
  const retryRef = useRef<(() => void) | null>(null)
  const setStreamingBoth = useCallback((value: boolean) => {
    streamingRef.current = value
    setIsStreaming(value)
  }, [])
  const setLetterBoth = useCallback((value: LetterRecord) => {
    letterRef.current = value
    setLetter(value)
  }, [])

  const persist = useCallback(
    (patch: Partial<LetterRecord>) => {
      const current = letterRef.current
      if (!current) return
      const next = { ...current, ...patch }
      setLetterBoth(next)
      void saveLetter(next)
    },
    [setLetterBoth],
  )

  /** Check the program and repair up to two rounds, merging each repaired statement once it is complete. */
  const checkAndRepair = useCallback(
    async (
      program: string,
      facts: ExtractResult['facts'],
      language: Language,
      transport: Transport,
    ) => {
      let violations: Violation[] = checkEasyRead(program, facts, language)
      let rounds = 0
      let current = program
      while (violations.length > 0 && rounds < MAX_REPAIR_ROUNDS) {
        setStatus({ kind: 'fixing' })
        const before = violations
        let patch = ''
        setStreamingBoth(true)
        let applied = ''
        await transport.repair({ program: current, violations, facts, language }, (delta) => {
          patch += delta
          // Each statement is swapped in once it is complete, so the screens never lose a page mid-repair.
          const done = completeStatements(patch)
          if (done !== applied) {
            applied = done
            setResponseBoth(mergeRepair(current, done))
          }
        })
        current = mergeRepair(current, patch)
        setResponseBoth(current)
        violations = checkEasyRead(current, facts, language)
        const message = repairMessage(before, violations, language)
        // Say what was fixed, and nothing when the repair fixed nothing.
        setStatus(message ? { kind: 'repaired', message } : null)
        rounds += 1
      }
      // A number the letter does not contain, or a date the app cannot write, never stays on a finished screen: its
      // statement goes, and the reader is told.
      const unknown = [
        ...violations.filter((v) => v.code === 'number-not-in-letter').map((v) => v.statementId),
        ...unreadableDateFacts(current),
      ]
      if (unknown.length > 0) {
        current = dropStatements(current, unknown)
        setResponseBoth(current)
        setStatus({ kind: 'info', message: t(language, 'droppedNumbers') })
      }
      setStreamingBoth(false)
      return current
    },
    [setResponseBoth, setStreamingBoth],
  )

  const runScreens = useCallback(
    async (record: LetterRecord, extract: ExtractResult, transport: Transport) => {
      setStreamingBoth(true)
      setStatus({ kind: 'writing' })
      let program = ''
      await transport.screens(
        { text: extract.text, facts: extract.facts, language: record.language },
        (delta) => {
          program += delta
          setResponseBoth(program)
        },
      )
      if (screenCount(program) === 0) {
        // Nothing readable came back: say so and offer to try again, never an empty page.
        setStreamingBoth(false)
        retryRef.current = () => void runScreens(record, extract, transport)
        setStatus({ kind: 'error', message: t(record.language, 'errorGeneric') })
        return
      }
      retryRef.current = null
      const final = await checkAndRepair(program, extract.facts, record.language, transport)
      setResponseBoth(final)
      persist({ program: final })
      if (checkEasyRead(final, extract.facts, record.language).length === 0) {
        setStatus(keepNotice)
      }
    },
    [checkAndRepair, persist, setResponseBoth, setStreamingBoth],
  )

  // Initialise: reload a saved letter, or run the pipeline from the navigation state.
  useEffect(() => {
    let cancelled = false
    async function init(): Promise<void> {
      const config = await loadConfig()
      const saved = id ? await loadLetter(id) : undefined
      if (cancelled) return
      if (saved) {
        setLetterBoth(saved)
        extractRef.current = {
          text: saved.text ?? '',
          language: saved.language,
          sender: saved.sender,
          kind: saved.kind,
          facts: saved.facts,
          deadlines: saved.deadlines,
        }
        checklistRef.current = saved.checklist
        setChecklist(saved.checklist)
        setDone(saved.done)
        setResponseBoth(saved.program)
        if (saved.example) {
          // An example letter replays its recording; what the recording does not hold goes live when there is a key.
          const recording = await loadRecording(saved.example)
          transportRef.current = createDemoTransport(recording, {
            live: config.demo ? undefined : liveTransport,
            screensDone: true,
          })
          setSuggestions(suggestedQuestions(recording))
        } else {
          transportRef.current = liveTransport
          setSuggestions(kindQuestions(saved.kind, saved.language))
        }
        setReady(true)
        return
      }
      if (navState?.example) {
        const recording = await loadRecording(navState.example)
        if (cancelled) return
        const extract = recording.extract
        const language = navState.language ?? extract.language
        const record: LetterRecord = {
          id: id ?? '',
          createdAt: Date.now(),
          sender: extract.sender,
          kind: extract.kind,
          language,
          facts: extract.facts,
          deadlines: extract.deadlines,
          text: extract.text,
          program: '',
          checklist: {},
          done: false,
          example: navState.example,
        }
        const transport = createDemoTransport(recording, {
          live: config.demo ? undefined : liveTransport,
        })
        transportRef.current = transport
        extractRef.current = extract
        setLetterBoth(record)
        setSuggestions(suggestedQuestions(recording))
        setReady(true)
        await runScreens(record, extract, transport)
        return
      }
      if (navState?.extract) {
        const extract = navState.extract
        const language = navState.language ?? extract.language
        const record: LetterRecord = {
          id: id ?? '',
          createdAt: Date.now(),
          sender: extract.sender,
          kind: extract.kind,
          language,
          facts: extract.facts,
          deadlines: extract.deadlines,
          text: extract.text,
          program: '',
          checklist: {},
          done: false,
        }
        transportRef.current = liveTransport
        extractRef.current = extract
        setLetterBoth(record)
        setSuggestions(kindQuestions(extract.kind, language))
        setReady(true)
        await runScreens(record, extract, liveTransport)
        return
      }
      navigate('/', { replace: true })
    }
    void init().catch(() => {
      if (!cancelled)
        setStatus({
          kind: 'error',
          message: t(letterRef.current?.language ?? 'en', 'errorGeneric'),
        })
    })
    return () => {
      cancelled = true
      stopSpeech()
    }
  }, [id])

  const screens = (parseResult?.root?.props.screens ?? []) as {
    typeName: string
    statementId?: string
    componentId?: string
    props: Record<string, unknown>
  }[]
  const count = screens.length
  const currentScreen = screens[currentIndex]

  // If a removed statement took a screen with it, the reader stays on a screen that exists.
  useEffect(() => {
    if (count > 0 && currentIndex > count - 1) setIndexBoth(count - 1)
  }, [count, currentIndex, setIndexBoth])

  // Stop speech and reset highlight whenever the reader navigates.
  useEffect(() => {
    stopSpeech()
    setSpeaking(false)
    setActiveLineId(null)
  }, [currentIndex])

  // Keyboard left/right turns the page, unless typing or an overlay is open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (overlay) return
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      // Right to left (Arabic): the next screen is to the left.
      const rtl = letterRef.current?.language === 'ar'
      const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
      const backward = rtl ? 'ArrowRight' : 'ArrowLeft'
      if (event.key === forward) setIndexBoth(Math.min(indexRef.current + 1, count - 1))
      if (event.key === backward) setIndexBoth(Math.max(indexRef.current - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [count, overlay, setIndexBoth])

  const toggleChecklist = useCallback(
    (name: string, index: number) => {
      const current = checklistRef.current
      const items = [...(current[name] ?? [])]
      items[index] = !items[index]
      const next = { ...current, [name]: items }
      checklistRef.current = next
      setChecklist(next)
      persist({ checklist: next })
    },
    [persist],
  )

  const ask = useCallback(
    async (question: string) => {
      const transport = transportRef.current
      const extract = extractRef.current
      const record = letterRef.current
      if (!transport || !extract || !record || streamingRef.current) return
      stopSpeech()
      setSpeaking(false)
      setStatus({ kind: 'writing' })
      setStreamingBoth(true)
      let answer = ''
      try {
        await transport.ask(
          {
            question,
            program: responseRef.current,
            text: extract.text,
            facts: extract.facts,
            language: record.language,
          },
          (delta) => {
            answer += delta
          },
        )
      } catch (error) {
        setStreamingBoth(false)
        const demo = error instanceof DemoQuestionError
        retryRef.current = demo ? null : () => void ask(question)
        setStatus(
          demo
            ? { kind: 'info', message: t(record.language, 'demoAskLine') }
            : { kind: 'error', message: t(record.language, 'errorGeneric') },
        )
        return
      }
      const before = screenCount(responseRef.current)
      const merged = appendAnswerScreens(responseRef.current, answer, indexRef.current)
      if (screenCount(merged) <= before) {
        // The answer held no screen: the reader stays where they are and can ask again.
        setStreamingBoth(false)
        retryRef.current = () => void ask(question)
        setStatus({ kind: 'error', message: t(record.language, 'errorGeneric') })
        return
      }
      retryRef.current = null
      setResponseBoth(merged)
      const final = await checkAndRepair(merged, extract.facts, record.language, transport)
      setResponseBoth(final)
      persist({ program: final })
      setStreamingBoth(false)
      setIndexBoth(Math.min(indexRef.current + 1, screenCount(final) - 1))
      setStatus(keepNotice)
    },
    [checkAndRepair, persist, setIndexBoth, setResponseBoth, setStreamingBoth],
  )

  const readAloud = useCallback(() => {
    if (speaking) {
      stopSpeech()
      setSpeaking(false)
      setActiveLineId(null)
      return
    }
    const record = letterRef.current
    if (!record || !currentScreen) return
    const lines: SpeechLine[] = []
    const title = currentScreen.props.title
    if (typeof title === 'string' && title) lines.push({ id: '__title', text: title })
    const nodes = (currentScreen.props.lines ?? []) as {
      typeName: string
      statementId?: string
      componentId?: string
      props: Record<string, unknown>
    }[]
    const words = (value: unknown): string => (typeof value === 'string' ? value : '')
    const list = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []
    const actions = (
      Array.isArray(currentScreen.props.actions) ? currentScreen.props.actions : []
    ) as typeof nodes
    // Everything on the screen is read, in order: lines, facts, checklists, choices, then the buttons.
    for (const node of [...nodes, ...actions]) {
      if (!node || typeof node !== 'object') continue
      const lineId = node.statementId ?? node.componentId ?? ''
      const p = node.props
      let text = ''
      if (node.typeName === 'Line') text = words(p.text)
      else if (node.typeName === 'Fact') {
        const date = p.kind === 'date'
        // Read as the band shows it: "84 euros", not "84.00 euros".
        const value = date
          ? formatDate(words(p.value), record.language)
          : p.kind === 'amount'
            ? plainAmounts(words(p.value))
            : words(p.value)
        // The day count on the band is read too ("in 30 days", "2 days late").
        const hint = date ? relativeHint(words(p.value), record.language) : null
        text = `${words(p.label)}. ${value}${hint ? `, ${hint}` : ''}`
      } else if (node.typeName === 'Checklist') text = [words(p.name), ...list(p.items)].join('. ')
      else if (node.typeName === 'Choice') text = [words(p.question), ...list(p.options)].join('. ')
      else if (node.typeName === 'BigButton') text = words(p.label)
      if (text.trim()) lines.push({ id: lineId, text })
    }
    if (lines.length === 0) return
    setSpeaking(true)
    speakLines(lines, record.language, setActiveLineId, () => {
      setSpeaking(false)
      setActiveLineId(null)
    })
  }, [speaking, currentScreen])

  const handleAction = useCallback(
    (event: LibraryActionEvent<typeof library>) => {
      const e = event as {
        type: string
        params: Record<string, unknown>
        humanFriendlyMessage?: string
      }
      const record = letterRef.current
      const language = record?.language ?? 'en'
      const text = (value: unknown): string => (typeof value === 'string' ? value : '')
      switch (e.type) {
        case 'Call':
          window.location.assign(`tel:${text(e.params.phone).replace(/[^\d+]/g, '')}`)
          break
        case 'Pay': {
          const extract = extractRef.current
          const pay: PayDetails = {
            amount: text(e.params.amount) || primaryAmount(extract?.facts ?? []) || '',
            reference: text(e.params.reference) || undefined,
            iban: text(e.params.iban) || undefined,
            due:
              text(e.params.due) ||
              primaryDate(extract?.facts ?? [], extract?.deadlines ?? []) ||
              undefined,
            // A payment link is offered only when the letter prints it.
            url: linkInLetter(text(e.params.url), extract?.text ?? '')
              ? text(e.params.url)
              : undefined,
          }
          setOverlay({ type: 'pay', pay })
          break
        }
        case 'Remind': {
          const date = text(e.params.date)
          const title = text(e.params.title)
          const ics = buildICS(date, title, `plain-screens-${id ?? 'letter'}`)
          const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = `${title || 'reminder'}.ics`
          anchor.click()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
          setStatus({ kind: 'info', message: t(language, 'calendarSaved') })
          break
        }
        case 'AskHelper':
          setOverlay({ type: 'helper', summary: text(e.params.summary) })
          break
        case 'Done':
          setDone(true)
          persist({ done: true })
          break
        case 'continue_conversation':
          void ask(text(e.params.message) || e.humanFriendlyMessage || '')
          break
        case 'open_url': {
          // Only web pages the letter itself gives: a link the model wrote never opens on its own.
          const url = text(e.params.url)
          if (linkInLetter(url, extractRef.current?.text ?? ''))
            window.open(url, '_blank', 'noopener')
          else setStatus({ kind: 'info', message: t(language, 'linkNotInLetter') })
          break
        }
      }
    },
    [ask, id, persist],
  )

  const notUnderstand = useCallback(() => {
    const title = typeof currentScreen?.props.title === 'string' ? currentScreen.props.title : ''
    void ask(notUnderstandQuestion(title))
  }, [ask, currentScreen])

  const touchX = useRef<number | null>(null)
  const touchY = useRef<number | null>(null)
  const onTouchStart = (event: React.TouchEvent): void => {
    touchX.current = event.touches[0]?.clientX ?? null
    touchY.current = event.touches[0]?.clientY ?? null
  }
  const onTouchEnd = (event: React.TouchEvent): void => {
    if (touchX.current === null) return
    const end = event.changedTouches[0]?.clientX ?? touchX.current
    const endY = event.changedTouches[0]?.clientY ?? touchY.current ?? 0
    const delta = end - touchX.current
    const deltaY = endY - (touchY.current ?? endY)
    touchX.current = null
    touchY.current = null
    // A sideways swipe turns the page; a scroll that drifts sideways does not.
    if (Math.abs(delta) < 60 || Math.abs(deltaY) > Math.abs(delta)) return
    // A swipe towards the start of the line turns the page: left in English, right in Arabic.
    const towardsStart = letterRef.current?.language === 'ar' ? delta > 0 : delta < 0
    if (towardsStart) setIndexBoth(Math.min(indexRef.current + 1, count - 1))
    else setIndexBoth(Math.max(indexRef.current - 1, 0))
  }

  if (!ready || !letter) {
    const lang = letter?.language ?? 'en'
    // A letter that could not be opened says so, with the way back, instead of loading for ever.
    return (
      <div className="ps-page">
        <div className="ps-status" role="status" aria-live="polite">
          {status?.kind === 'error' ? (
            <>
              {status.message}
              <button type="button" className="ps-link" onClick={() => navigate('/')}>
                {t(lang, 'myLetters')}
              </button>
            </>
          ) : (
            <>
              <span className="ps-spinner" />
              {t(lang, 'loading')}
            </>
          )}
        </div>
      </div>
    )
  }

  const language = letter.language
  const dir = language === 'ar' ? 'rtl' : 'ltr'
  const statusMessage =
    status?.kind === 'writing'
      ? t(language, 'writing')
      : status?.kind === 'fixing'
        ? t(language, 'fixing')
        : (status?.message ?? '')

  return (
    <LetterContext.Provider
      value={{ language, currentIndex, checklist, toggleChecklist, activeLineId, isStreaming }}
    >
      <div className="ps-letter" lang={language} dir={dir}>
        <div className="ps-letter-top">
          <button
            type="button"
            className="ps-link"
            onClick={() => navigate('/')}
            style={{ textDecoration: 'none' }}
          >
            <Icon name="home" />
            <span className="ps-visually-hidden">{t(language, 'myLetters')}</span>
          </button>
          <span className="ps-letter-sender">{letter.sender}</span>
          <button
            type="button"
            className="ps-pager-read"
            data-speaking={speaking}
            onClick={readAloud}
            style={{ borderColor: 'var(--ink)', color: 'var(--ink)' }}
          >
            <Icon name={speaking ? 'stop' : 'speaker'} />
            {speaking ? t(language, 'stopReading') : t(language, 'readAloud')}
          </button>
        </div>

        {/* The live region is always there, so a screen reader announces each new status as it changes. */}
        <div role="status" aria-live="polite">
          {statusMessage ? (
            <div className="ps-status" data-repair={status?.kind === 'repaired'}>
              {status?.kind === 'writing' || status?.kind === 'fixing' ? (
                <span className="ps-spinner" />
              ) : null}
              {statusMessage}
              {status?.kind === 'error' && retryRef.current ? (
                <button type="button" className="ps-link" onClick={() => retryRef.current?.()}>
                  {t(language, 'tryAgain')}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="ps-screen-scroll" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {done ? (
            <div className="ps-done-banner">
              <Icon name="check" />
              {t(language, 'doneText')}
            </div>
          ) : null}
          <div className="ps-screen-stage" aria-busy={isStreaming}>
            <Renderer
              response={response}
              library={library}
              isStreaming={isStreaming}
              onAction={handleAction}
              onParseResult={setParseResult}
            />
          </div>
          {count > 0 ? (
            <div style={{ maxWidth: 880, margin: '24px auto 0' }}>
              <button
                type="button"
                className="ps-btn-secondary ps-tap"
                onClick={notUnderstand}
                disabled={isStreaming}
              >
                <Icon name="question" />
                {t(language, 'notUnderstand')}
              </button>
            </div>
          ) : null}
          {/* Below the screen, not pinned over it: on a phone the screen keeps the whole view. */}
          {count > 0 ? (
            <AskBar
              language={language}
              onAsk={(question) => void ask(question)}
              suggestions={suggestions.length > 0 ? suggestions : undefined}
              disabled={isStreaming}
            />
          ) : null}
          {letter.text ? (
            <div style={{ maxWidth: 880, margin: '8px auto 0' }}>
              <button
                type="button"
                className="ps-link ps-tap"
                onClick={() => setOverlay({ type: 'letter' })}
              >
                {t(language, 'showLetter')}
              </button>
            </div>
          ) : null}
        </div>

        <nav className="ps-pager" aria-label={t(language, 'screensNav')}>
          <button
            type="button"
            className="ps-pager-btn"
            onClick={() => setIndexBoth(Math.max(currentIndex - 1, 0))}
            disabled={currentIndex === 0}
          >
            <Icon name="arrow-left" />
            {t(language, 'back')}
          </button>
          <span className="ps-pager-count" aria-live="polite">
            {t(language, 'pageOf', { i: currentIndex + 1, n: Math.max(count, 1) })}
          </span>
          <button
            type="button"
            className="ps-pager-btn"
            onClick={() => setIndexBoth(Math.min(currentIndex + 1, count - 1))}
            disabled={currentIndex >= count - 1}
          >
            {t(language, 'next')}
            <Icon name="arrow-right" />
          </button>
        </nav>

        {overlay?.type === 'pay' ? (
          <PayOverlay pay={overlay.pay} language={language} onClose={() => setOverlay(null)} />
        ) : null}
        {overlay?.type === 'letter' ? (
          <LetterTextOverlay
            text={letter.text ?? ''}
            language={language}
            onClose={() => setOverlay(null)}
          />
        ) : null}
        {overlay?.type === 'helper' ? (
          <HelperOverlay
            summary={overlay.summary}
            language={language}
            onClose={() => setOverlay(null)}
          />
        ) : null}
      </div>
    </LetterContext.Provider>
  )
}
