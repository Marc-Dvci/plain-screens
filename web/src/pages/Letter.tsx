import { Renderer, type LibraryActionEvent } from '@openuidev/react-lang'
import type { ElementNode, ParseResult } from '@openuidev/lang-core'
import { buildICS } from '@shared/ics'
import { dateHint, formatDate, plainAmounts } from '@shared/dates'
import { decisionPaths, openSteps, pathProgram, pathsOf, ticksKey } from '@shared/decision'
import { checkEasyRead, type LetterContext as CheckedLetter } from '@shared/easyread'
import { evidence, type SourceSpan } from '@shared/facts'
import { lastDay } from '@shared/periods'
import { actionSteps, screenActions } from '@shared/actions'
import { actionProblem, checkedPhone, matches, payment, reminder, sourceFor } from '@shared/tasks'
import { localCopy, searchNotice } from '../lib/local'
import type { FactKind } from '@shared/types'
import { t } from '@shared/i18n'
import { notUnderstandQuestion } from '@shared/prompts'
import type {
  ExtractResult,
  Language,
  Letter as LetterRecord,
  PathChoice,
  Violation,
} from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { AskBar } from '../components/AskBar'
import { HelperOverlay } from '../components/HelperOverlay'
import { LetterTextOverlay } from '../components/LetterTextOverlay'
import { Icon } from '../components/icons'
import { PayOverlay, type PayDetails } from '../components/PayOverlay'
import { library, LetterContext } from '../library'
import { ApiError, liveTransport } from '../lib/api'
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
import { loadConfig } from '../lib/config'
import { errorText, keyProblem } from '../lib/errors'
import { speakLines, stopSpeech, type SpeechLine } from '../lib/speech'
import { loadLetter, saveLetter } from '../lib/storage'
import type { Transport } from '../lib/transport'

type Status = {
  kind: 'writing' | 'fixing' | 'repaired' | 'info' | 'error'
  message?: string
  /** The failure is fixed on the Model key page, not by trying again. */
  key?: boolean
} | null

/** The model an example letter may ask beyond its recordings: only the visitor's own key, never the site's. */
async function exampleLive(): Promise<Transport | undefined> {
  return (await loadConfig()).ownKey ? liveTransport : undefined
}

/** The status for a failure: its plain sentence, and whether the key page is the way out. */
function failed(language: Language, error: unknown): Status {
  return { kind: 'error', message: errorText(language, error), key: keyProblem(error) }
}
type OverlayState =
  | { type: 'pay'; pay: PayDetails }
  | { type: 'helper'; summary: string }
  | { type: 'letter'; span?: SourceSpan; note?: string }
  | null
interface NavState {
  extract?: ExtractResult
  example?: string
  language?: Language
}

const MAX_REPAIR_ROUNDS = 2

/** A button works only when the letter backs it: see shared/tasks.ts. */
function authorize(
  record: LetterRecord,
  name: string,
  params: Record<string, unknown>,
  index: number,
): boolean {
  if (record.local) return false
  const action = screenActions(record.program).find((a) => matches(a, name, params, index))
  return !!action && actionProblem(record, action) === null
}

/** What the checker needs from a letter besides its facts. */
function checkedLetter(record: LetterRecord): CheckedLetter {
  return {
    text: record.text,
    kind: record.kind,
    deadlines: record.deadlines,
    exclusive: record.exclusive,
    choice: record.choice,
    paths: record.decisionProgram ? decisionPaths(record.decisionProgram) : undefined,
  }
}

function reviewed(record: LetterRecord, program: string) {
  return !checkEasyRead(program, record.facts, record.language).some(
    (v) => v.code === 'number-not-in-letter' || v.code === 'date-format',
  )
}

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
  const [search, setSearch] = useState('')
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
    if (value) {
      setOverlay(null)
      stopSpeech()
      setSpeaking(false)
      setActiveLineId(null)
    }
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
      if (next.choice) next.branches = { ...next.branches, [next.choice.label]: next.program }
      setLetterBoth(next)
      void saveLetter(next).catch(() =>
        setStatus({ kind: 'error', message: t(next.language, 'errorGeneric') }),
      )
    },
    [setLetterBoth],
  )

  /** Check the program and repair up to two rounds, merging each repaired statement once it is complete. */
  const checkAndRepair = useCallback(
    async (program: string, record: LetterRecord, transport: Transport) => {
      const { facts, language, exclusive, choice } = record
      const check = (text: string): Violation[] =>
        checkEasyRead(text, facts, language, checkedLetter(record))
      let violations = check(program)
      let rounds = 0
      let current = program
      while (violations.length > 0 && rounds < MAX_REPAIR_ROUNDS) {
        setStatus({ kind: 'fixing' })
        const before = violations
        let patch = ''
        setStreamingBoth(true)
        let applied = ''
        await transport.repair(
          { program: current, violations, facts, language, exclusive, choice },
          (delta) => {
            patch += delta
            // Each statement is swapped in once it is complete, so the screens never lose a page mid-repair.
            const done = completeStatements(patch)
            if (done !== applied) {
              applied = done
              setResponseBoth(mergeRepair(current, done))
            }
          },
        )
        current = mergeRepair(current, patch)
        setResponseBoth(current)
        violations = check(current)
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
      if (!screenCount(current) || !reviewed(record, current)) throw new Error('Review failed')
      return current
    },
    [setResponseBoth, setStreamingBoth],
  )

  const runScreens = useCallback(
    async (record: LetterRecord, extract: ExtractResult, transport: Transport) => {
      setStreamingBoth(true)
      try {
        setStatus({ kind: 'writing' })
        let program = ''
        await transport.screens(
          {
            text: extract.text,
            facts: extract.facts,
            language: record.language,
            exclusive: record.exclusive,
          },
          (delta) => {
            program += delta
            setResponseBoth(program)
          },
        )
        if (screenCount(program) === 0) {
          // Nothing readable came back: say so and offer to try again, never an empty page.
          setResponseBoth('')
          setStreamingBoth(false)
          retryRef.current = () => void runScreens(record, extract, transport)
          setStatus({ kind: 'error', message: t(record.language, 'errorEmpty') })
          return
        }
        retryRef.current = null
        const final = await checkAndRepair(program, record, transport)
        setResponseBoth(final)
        persist({ ...record, program: final })
        // A reader who has turned the page while the screens were written stays there.
        setIndexBoth(Math.min(indexRef.current, screenCount(final) - 1))
        setStreamingBoth(false)
        setStatus(keepNotice)
      } catch (error) {
        setResponseBoth('')
        setStreamingBoth(false)
        retryRef.current = () => void runScreens(record, extract, transport)
        setStatus(failed(record.language, error))
      }
    },
    [checkAndRepair, persist, setResponseBoth, setStreamingBoth, setIndexBoth],
  )

  // Initialise: reload a saved letter, or run the pipeline from the navigation state.
  useEffect(() => {
    let cancelled = false
    async function init(): Promise<void> {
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
          exclusive: saved.exclusive,
        }
        checklistRef.current = saved.checklist
        setChecklist(saved.checklist)
        setDone(saved.done)
        setResponseBoth(saved.program)
        if (saved.local) {
          setReady(true)
          return
        }
        if (saved.example) {
          // An example sends a question it has no recording for to a model only with the visitor's own key.
          const recording = await loadRecording(saved.example)
          transportRef.current = createDemoTransport(recording, {
            live: await exampleLive(),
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
        const language = extract.language
        const record: LetterRecord = {
          id: id ?? '',
          createdAt: Date.now(),
          sender: extract.sender,
          kind: extract.kind,
          language,
          facts: extract.facts,
          deadlines: extract.deadlines,
          exclusive: extract.exclusive,
          text: extract.text,
          program: '',
          checklist: {},
          done: false,
          example: navState.example,
        }
        const transport = createDemoTransport(recording, { live: await exampleLive() })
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
          exclusive: extract.exclusive,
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
    void init().catch((error: unknown) => {
      if (!cancelled) setStatus(failed(letterRef.current?.language ?? 'en', error))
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

  // If a removed statement took a screen with it, the reader stays on a screen that exists. The parsed screens can be
  // one render behind the program, so the program is counted: an answer to a question asked on the last screen opens.
  useEffect(() => {
    if (count === 0 || currentIndex < count) return
    const last = screenCount(responseRef.current) - 1
    if (currentIndex > last) setIndexBoth(Math.max(last, 0))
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
    (title: string, index: number) => {
      const current = checklistRef.current
      const name = letterRef.current ? ticksKey(letterRef.current, title) : title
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
            exclusive: record.exclusive,
            choice: record.choice,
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
            : failed(record.language, error),
        )
        return
      }
      try {
        const before = screenCount(responseRef.current)
        const merged = appendAnswerScreens(responseRef.current, answer, indexRef.current)
        if (screenCount(merged) <= before) {
          // The answer held no screen: the reader stays where they are and can ask again.
          setStreamingBoth(false)
          retryRef.current = () => void ask(question)
          setStatus({ kind: 'error', message: t(record.language, 'errorEmpty') })
          return
        }
        retryRef.current = null
        setResponseBoth(merged)
        const final = await checkAndRepair(merged, record, transport)
        setResponseBoth(final)
        persist({ program: final })
        setStreamingBoth(false)
        setIndexBoth(Math.min(indexRef.current + 1, screenCount(final) - 1))
        setStatus(keepNotice)
      } catch (error) {
        setResponseBoth(record.program)
        setStreamingBoth(false)
        retryRef.current = () => void ask(question)
        setStatus(failed(record.language, error))
      }
    },
    [checkAndRepair, persist, setIndexBoth, setResponseBoth, setStreamingBoth],
  )

  /** Show a program the app already has: a path written earlier, or the decision itself. */
  const showScreens = useCallback(
    (patch: Partial<LetterRecord> & { program: string }) => {
      stopSpeech()
      setSpeaking(false)
      setActiveLineId(null)
      setOverlay(null)
      setStatus(null)
      setDone(false)
      setResponseBoth(patch.program)
      setIndexBoth(0)
      window.scrollTo({ top: 0 })
      persist({ ...patch, done: false })
    },
    [persist, setIndexBoth, setResponseBoth],
  )

  /** The reader picked a path of the Decision: the model writes its screens as an edit of the ones that asked. */
  const choosePath = useCallback(
    async (path: PathChoice) => {
      const transport = transportRef.current
      const record = letterRef.current
      if (!transport || !record || streamingRef.current) return
      const decisionProgram = record.decisionProgram ?? record.program
      const before = record.branches?.[path.label]
      if (before) {
        showScreens({ choice: path, decisionProgram, program: before })
        return
      }
      const next: LetterRecord = { ...record, choice: path, decisionProgram, done: false }
      setDone(false)
      setStatus({ kind: 'writing' })
      setStreamingBoth(true)
      try {
        let edit = ''
        await transport.choose(
          {
            path,
            program: decisionProgram,
            text: record.text ?? '',
            facts: record.facts,
            language: record.language,
          },
          (delta) => {
            edit += delta
            const program = pathProgram(decisionProgram, completeStatements(edit))
            if (program === decisionProgram || program === responseRef.current) return
            if (responseRef.current === record.program) {
              setIndexBoth(0)
              window.scrollTo({ top: 0 })
            }
            setResponseBoth(program)
          },
        )
        const written = pathProgram(decisionProgram, edit)
        if (written === decisionProgram) throw new ApiError('empty', 'No screens for this path')
        setResponseBoth(written)
        const final = await checkAndRepair(written, next, transport)
        retryRef.current = null
        setResponseBoth(final)
        persist({ ...next, program: final })
        setIndexBoth(Math.min(indexRef.current, screenCount(final) - 1))
        setStreamingBoth(false)
        setStatus(keepNotice)
      } catch (error) {
        setResponseBoth(record.program)
        setIndexBoth(0)
        setStreamingBoth(false)
        const demo = error instanceof DemoQuestionError
        retryRef.current = demo ? null : () => void choosePath(path)
        setStatus(
          demo
            ? { kind: 'info', message: t(record.language, 'demoAskLine') }
            : failed(record.language, error),
        )
      }
    },
    [checkAndRepair, persist, setIndexBoth, setResponseBoth, setStreamingBoth, showScreens],
  )

  const changeChoice = useCallback(() => {
    const record = letterRef.current
    if (!record?.decisionProgram || streamingRef.current) return
    showScreens({ choice: undefined, program: record.decisionProgram })
  }, [showScreens])

  const readAloud = useCallback(() => {
    if (speaking) {
      stopSpeech()
      setSpeaking(false)
      setActiveLineId(null)
      return
    }
    const record = letterRef.current
    if (
      !record ||
      !currentScreen ||
      streamingRef.current ||
      record.program !== responseRef.current ||
      (!record.local && !reviewed(record, record.program))
    )
      return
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
        const hint = date ? dateHint(words(p.value), record.language, record.deadlines) : null
        text = `${words(p.label)}. ${value}${hint ? `, ${hint}` : ''}`
      } else if (node.typeName === 'Checklist') text = [words(p.name), ...list(p.items)].join('. ')
      else if (node.typeName === 'Choice') text = [words(p.question), ...list(p.options)].join('. ')
      else if (node.typeName === 'Decision')
        text = [words(p.question), ...pathsOf(node as ElementNode).map((path) => path.label)].join(
          '. ',
        )
      else if (node.typeName === 'BigButton') {
        const step = actionSteps(p.action)[0]
        if (step && authorize(record, step.name, step.params, indexRef.current))
          text = words(p.label)
      }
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
      if (
        !record ||
        streamingRef.current ||
        record.program !== responseRef.current ||
        !reviewed(record, record.program)
      )
        return
      if (
        e.type !== 'continue_conversation' &&
        !authorize(record, e.type, e.params ?? {}, indexRef.current)
      ) {
        setOverlay({ type: 'letter' })
        return
      }
      const language = record.language
      const text = (value: unknown): string => (typeof value === 'string' ? value : '')
      switch (e.type) {
        case 'Call':
          if (record.example) {
            setOverlay({
              type: 'letter',
              span: sourceFor(record, { kind: 'phone', value: text(e.params.phone) }),
            })
          } else window.location.assign(`tel:${text(e.params.phone).replace(/[^\d+]/g, '')}`)
          break
        case 'Pay': {
          const offer = payment(record, new Date(), indexRef.current)
          if (!offer) return
          setOverlay({
            type: 'pay',
            pay: {
              amount: offer.amount,
              reference: offer.reference,
              due: offer.due,
              iban: offer.iban,
              url: record.example ? undefined : offer.url,
              preview: !!record.example,
              offerId: offer.id,
              source: record.text?.slice(offer.spans.offer!.start, offer.spans.offer!.end),
            },
          })
          break
        }
        case 'Remind': {
          const task = reminder(record, indexRef.current)
          if (!task) return
          const { date, title, appointment } = task
          const ics = buildICS(date, title, `plain-screens-${id ?? 'letter'}`, appointment)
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

  // An offer can end while its screen is open: the button and the pay helper go with it.
  const [, setNow] = useState(0)
  useEffect(() => {
    const refresh = (): void => {
      const record = letterRef.current
      if (!record || streamingRef.current || !record.program) return
      if (!payment(record)) setOverlay((old) => (old?.type === 'pay' ? null : old))
      setNow(Date.now())
    }
    const timer = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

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

  const locked =
    isStreaming ||
    !letter.program ||
    response !== letter.program ||
    (!letter.local && !reviewed(letter, letter.program))
  const blocked =
    !locked &&
    screenActions(letter.program).some(
      (a) => a.index === currentIndex && !authorize(letter, a.name, a.params, currentIndex),
    )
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
      value={{
        language,
        currentIndex,
        checklist: Object.fromEntries(
          Object.entries(checklist).flatMap(([name, ticks]) => {
            const prefix = ticksKey(letter, '')
            return name.startsWith(prefix) ? [[name.slice(prefix.length), ticks]] : []
          }),
        ),
        toggleChecklist,
        deadlines: letter.deadlines,
        choosePath: (path) => void choosePath(path),
        activeLineId,
        isStreaming: locked,
        unchecked: !letter.local && response !== letter.program,
        example: !!letter.example,
        canCall: (phone) => checkedPhone(letter, phone),
        allowed: (label) => {
          const actions = screenActions(letter.program).filter(
            (a) => a.index === currentIndex && a.label === label,
          )
          const step = actions[0]
          return (
            !locked &&
            actions.length === 1 &&
            !!step &&
            authorize(letter, step.name, step.params, currentIndex)
          )
        },
        showSource: (kind, value) => {
          const text = letter.text ?? ''
          const offer = payment(letter, new Date(), currentIndex)
          const found =
            offer?.spans.offer &&
            ((kind === 'amount' && value === offer.amount) ||
              (kind === 'date' && value === offer.due))
              ? offer.spans.offer
              : sourceFor(letter, { kind: kind as FactKind, value })
          const start = found ? text.lastIndexOf('\n', found.start - 1) + 1 : 0
          const end = found ? text.indexOf('\n', found.end) : -1
          stopSpeech()
          setSpeaking(false)
          // A last day the app counted: the sentence that gives the period, and how the day follows from it.
          const counted = kind === 'date' && evidence({ kind, value }, text).length === 0
          const period = counted && found ? lastDay(text, value) : undefined
          if (period) {
            const note = t(language, 'countedFrom', {
              start: formatDate(period.from, language),
              end: formatDate(period.date, language),
            })
            setOverlay({ type: 'letter', span: period, note })
            return
          }
          setOverlay({
            type: 'letter',
            span: found ? { start, end: end < 0 ? text.length : end } : undefined,
          })
        },
      }}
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
            disabled={locked}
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
              {status?.kind === 'error' && status.key ? (
                <Link to="/key" className="ps-link">
                  {t(language, 'modelKey')}
                </Link>
              ) : status?.kind === 'error' && retryRef.current ? (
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
          {letter.choice && !locked ? (
            <button className="ps-link ps-tap ps-change" onClick={changeChoice}>
              {t(language, 'changeChoice')}
            </button>
          ) : null}
          {blocked ? (
            <p className="ps-notice" role="status">
              {t(language, 'checkOriginal')}{' '}
              <button className="ps-link ps-tap" onClick={() => setOverlay({ type: 'letter' })}>
                {t(language, 'showLetter')}
              </button>
            </p>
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
          {count > 0 && !letter.local ? (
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
          {count > 0 && !letter.local ? (
            <AskBar
              language={language}
              onAsk={(question) => void ask(question)}
              suggestions={suggestions.length > 0 ? suggestions : undefined}
              disabled={isStreaming}
            />
          ) : null}
          {letter.local ? (
            <form
              className="ps-search"
              onSubmit={(event) => {
                event.preventDefault()
                const span = searchNotice(letter.text ?? '', search)
                if (span) {
                  setOverlay({ type: 'letter', span })
                  setStatus(null)
                } else setStatus({ kind: 'info', message: localCopy(language)[3] })
              }}
            >
              <label htmlFor="find">{localCopy(language)[2]}</label>
              <input
                id="find"
                className="ps-textarea"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <button type="submit" className="ps-btn-secondary ps-tap">
                {t(language, 'showLetter')}
              </button>
            </form>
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

        {overlay?.type === 'pay' &&
        !locked &&
        payment(letter, new Date(), currentIndex)?.id === overlay.pay.offerId ? (
          <PayOverlay
            pay={overlay.pay}
            language={language}
            onClose={() => {
              stopSpeech()
              setOverlay(null)
            }}
          />
        ) : null}
        {overlay?.type === 'letter' ? (
          <LetterTextOverlay
            text={letter.text ?? ''}
            span={overlay.span}
            note={overlay.note}
            language={language}
            onClose={() => {
              stopSpeech()
              setOverlay(null)
            }}
          />
        ) : null}
        {overlay?.type === 'helper' ? (
          <HelperOverlay
            summary={overlay.summary}
            steps={openSteps(letter)}
            language={language}
            onClose={() => {
              stopSpeech()
              setOverlay(null)
            }}
          />
        ) : null}
      </div>
    </LetterContext.Provider>
  )
}
