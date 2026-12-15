import { actionSteps, screenActions } from './actions'
import { createParser, type ElementNode, type ParseResult, type Parser } from '@openuidev/lang-core'
import { allowedNumbers, unexplainedNumbers } from './facts'
import { pathsOf } from './decision'
import { otherLanguage } from './language'
import { getHeadlessLibrary } from './library-spec'
import { parseISODate } from './dates'
import { ALL_MONTH_NAMES } from './months'
import { periodEnds } from './periods'
import { actionProblem, OTHER_PURPOSE, type Source } from './tasks'
import {
  LANGUAGE_NAMES,
  type Fact,
  type Language,
  type PathChoice,
  type Violation,
  type ViolationCode,
} from './types'

/**
 * The Easy Read checker. When a stream ends, the evaluated program is parsed
 * with createParser and walked here. Every rule the library encodes is verified
 * against the letter's facts, and each breach becomes a { code, statementId,
 * message } the repair step can act on.
 */

// Created lazily so importing this module never runs library work at global scope.
let parser: Parser | null = null
function getParser(): Parser {
  parser ??= createParser(getHeadlessLibrary().toJSONSchema(), 'Screens')
  return parser
}

/** Scripts that do not separate words with spaces are counted as characters / 2. */
const SPACELESS = /[\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/
const THAI = /[\u0e00-\u0e7f]/

export function countWords(text: string, language: Language): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  // CJK and Thai do not separate words with spaces; every language we ship does.
  if (SPACELESS.test(trimmed) || THAI.test(trimmed)) {
    return Math.ceil(trimmed.replace(/\s/g, '').length / 2)
  }
  // Arabic diacritics are marks, not letters of their own.
  const cleaned = language === 'ar' ? trimmed.replace(/[\u064B-\u0652\u0670]/g, '') : trimmed
  return cleaned.split(/\s+/).filter(Boolean).length
}

/** Abbreviations Easy Read forbids: short forms and dotted initials across the languages we ship. */
const ABBREVIATIONS =
  /\b(?:e\.g\.?|i\.e\.?|etc\.?|approx\.?|dept\.?|c\/o|z\.b\.?|bzw\.?|usw\.?|ca\.?|nº|n°|Mr|Mrs|Ms|Dr|Dra|Prof|St|Str|Jr|Sr|Sra|Srta|No|Nr|Ref|Tel|Fax|Inc|Ltd|Co|Corp|Ave|Rd|Blvd|ul|al|mgr|inż|вул|буд|кв|тел|грн|коп|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Mon|Tue|Tues|Wed|Thu|Thur|Fri|Sat|Sun|M|Mme|Mlle|Ud|Vd)\./

/** A dotted initial like "J." in "J. Smith". */
const INITIAL = /\b[A-Z]\.(?=\s|$)/

export function hasAbbreviation(text: string): boolean {
  return ABBREVIATIONS.test(text) || INITIAL.test(text)
}

/** Words of two or more cased letters written entirely in capitals (emphasis, not data). */
export function allCapsWords(text: string): string[] {
  const found: string[] = []
  for (const raw of text.split(/\s+/)) {
    const word = raw.replace(/[^\p{L}\p{N}]/gu, '')
    // Postal codes and reference codes ("BK2", "9LM") and "PO Box" are data, not shouting.
    if (/\d/.test(word) || word === 'PO') continue
    const cased = word.replace(/[^\p{L}]/gu, '')
    if (cased.length >= 2 && word === word.toUpperCase() && word !== word.toLowerCase()) {
      found.push(raw)
    }
  }
  return found
}

/**
 * Sentences in a line: a full stop, question or exclamation mark followed by a space and
 * more words ends one. "84.00" and "09:30" never split, because no space follows the mark.
 */
export function sentenceCount(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return 1 + (trimmed.match(/[.!?؟。](?=\s+\S)/gu) ?? []).length
}

/**
 * Words for "today", "tomorrow" and "yesterday" in each language the screens are written in.
 * The model does not know the day the reader opens the screens; the app writes "in 12 days"
 * from the letter's dates instead. German "Morgen" (morning) and Spanish "la mañana" or "esta mañana"
 * (the morning, this morning) are not "tomorrow" and pass.
 */
const RELATIVE_DAYS: Record<Language, RegExp> = {
  en: /(?<!\p{L})(?:today|tomorrow|yesterday|tonight)(?!\p{L})/iu,
  fr: /(?<!\p{L})(?:aujourd['’]hui|demain|hier|ce soir)(?!\p{L})/iu,
  es: /(?<!\p{L})(?:hoy|(?<!(?:la|esta|cada|una|esa) )mañana|ayer|esta noche)(?!\p{L})/iu,
  de: /(?<!\p{L})(?:[Hh]eute|morgen|[Gg]estern|[Üü]bermorgen)(?!\p{L})/u,
  ar: /(?<!\p{L})(?:اليوم|غدا|غدًا|غداً|أمس|الليلة)(?!\p{L})/u,
  uk: /(?<!\p{L})(?:сьогодні|завтра|вчора|учора)(?!\p{L})/iu,
  pl: /(?<!\p{L})(?:dziś|dzisiaj|jutro|wczoraj)(?!\p{L})/iu,
  pt: /(?<!\p{L})(?:hoje|amanhã|ontem)(?!\p{L})/iu,
}

export function relativeDay(text: string, language: Language): string | null {
  return text.match(RELATIVE_DAYS[language])?.[0] ?? null
}

function isElement(value: unknown): value is ElementNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: string }).type === 'element' &&
    typeof (value as { typeName?: string }).typeName === 'string'
  )
}

function asElements(value: unknown): ElementNode[] {
  return Array.isArray(value) ? value.filter(isElement) : []
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function idOf(node: ElementNode): string {
  return node.statementId ?? node.componentId ?? 'root'
}

/** The letter behind a program: with it, the checker also verifies every button and the reader's choice. */
export interface LetterContext extends Omit<Source, 'program' | 'facts'> {
  /** The paths the letter's first Decision offered, so a comparison ends on the same ones. */
  paths?: PathChoice[]
}

/**
 * The text without the references and addresses the letter prints: their capitals ("HD 7730 4182") are copied data,
 * and the reader needs them as they are.
 */
function withoutPrintedCodes(text: string, facts: Fact[]): string {
  return facts
    .filter((fact) => (fact.kind === 'reference' || fact.kind === 'place') && fact.value.trim())
    .reduce((rest, fact) => rest.replaceAll(fact.value.trim(), ' '), text)
}

interface Ctx {
  program: string
  letter?: LetterContext
  language: Language
  allowed: Set<string>
  facts: Fact[]
  violations: Violation[]
}

function push(ctx: Ctx, code: ViolationCode, statementId: string, message: string): void {
  ctx.violations.push({ code, statementId, message })
}

/** Prose rules (abbreviations, capitals) and number rules on one reader-facing string. */
/** A date written as digits inside a sentence ("2027-01-08", "08/01/2027"): the app cannot write it for the reader. */
const DATE_IN_TEXT = /(?<!\d)(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4})(?!\d)/

/** A written date ("24 December 2026", "December 24", "24 de diciembre") in the languages the screens use. */
const MONTHS = ALL_MONTH_NAMES.join('|')
const WRITTEN_DATE = new RegExp(
  `(?<!\\d)\\d{1,2}\\.?\\s+(?:de\\s+)?(?:${MONTHS})(?!\\p{L})(?:,?\\s+(?:de\\s+)?\\d{4})?|(?<!\\p{L})(?:${MONTHS})\\s+\\d{1,2}(?!\\d)(?:,?\\s+\\d{4})?`,
  'iu',
)

const DATE_IN_TEXT_ALL = new RegExp(DATE_IN_TEXT.source, 'g')
const WRITTEN_DATE_ALL = new RegExp(WRITTEN_DATE.source, 'giu')

export function dateInText(text: string): boolean {
  return DATE_IN_TEXT.test(text) || WRITTEN_DATE.test(text)
}

function checkText(
  ctx: Ctx,
  text: string,
  statementId: string,
  prose: boolean,
  datesAllowed = false,
): void {
  if (!text) return
  const dated = prose && !datesAllowed && dateInText(text)
  if (dated) {
    push(
      ctx,
      'date-format',
      statementId,
      `Do not write a date inside a sentence. Put it in a date Fact, and the app writes it for the reader: "${text}"`,
    )
  }
  if (prose) {
    if (hasAbbreviation(text)) {
      push(
        ctx,
        'abbreviation',
        statementId,
        `Write the words in full, without short forms: "${text}"`,
      )
    }
    const caps = allCapsWords(withoutPrintedCodes(text, ctx.facts))
    if (caps.length > 0) {
      push(ctx, 'all-caps', statementId, `Do not write words in all capitals: ${caps.join(', ')}`)
    }
    const day = relativeDay(text, ctx.language)
    if (day) {
      push(
        ctx,
        'relative-day',
        statementId,
        `Do not write "${day}": the app writes the time left from the letter's dates. Use the date fact instead: "${text}"`,
      )
    }
  }
  // A date written inside a sentence is reported once, by the date rule, not again as unknown numbers.
  const counted = dated ? text.replace(DATE_IN_TEXT_ALL, ' ').replace(WRITTEN_DATE_ALL, ' ') : text
  for (const number of unexplainedNumbers(counted, ctx.allowed)) {
    push(
      ctx,
      'number-not-in-letter',
      statementId,
      `The number ${number} is not in the letter's facts. Use only the facts given.`,
    )
  }
}

function checkDate(ctx: Ctx, value: string, statementId: string): void {
  if (!parseISODate(value)) {
    push(
      ctx,
      'date-format',
      statementId,
      `Write the date as YYYY-MM-DD, a real calendar day: "${value}"`,
    )
  }
}

/** One sentence per line, question or checklist item: two ideas go on two lines. */
function checkOneSentence(ctx: Ctx, text: string, id: string): void {
  if (sentenceCount(text) > 1) {
    push(
      ctx,
      'one-sentence',
      id,
      `Write one sentence here, and put the next idea on its own line: "${text}"`,
    )
  }
}

function checkLine(ctx: Ctx, node: ElementNode): void {
  const id = idOf(node)
  const text = str(node.props.text)
  if (countWords(text, ctx.language) > 15) {
    push(
      ctx,
      'line-too-long',
      id,
      `This sentence has more than 15 words. Make it shorter: "${text}"`,
    )
  }
  checkOneSentence(ctx, text, id)
  checkText(ctx, text, id, true)
}

function checkFact(ctx: Ctx, node: ElementNode): void {
  const id = idOf(node)
  const kind = str(node.props.kind)
  const value = str(node.props.value)
  const label = str(node.props.label)
  if (kind === 'date') checkDate(ctx, value, id)
  const period =
    kind === 'date' && periodEnds(ctx.letter?.text ?? '').filter((e) => e.from === value)
  if (period && period.length > 0)
    push(
      ctx,
      'date-format',
      id,
      `${value} is the day the letter was written. Show the last day instead, so the reader has nothing to count: ${period.map((e) => `${e.date} ("${e.sentence}")`).join(' or ')}.`,
    )
  // The value is data (an IBAN is capitals by nature); the label is prose. A malformed date is reported once,
  // by the date rule.
  if (kind !== 'date' || parseISODate(value)) checkText(ctx, value, id, false)
  checkText(ctx, label, id, true)
}

function checkChoice(ctx: Ctx, node: ElementNode): void {
  const id = idOf(node)
  const question = str(node.props.question)
  const options = Array.isArray(node.props.options) ? node.props.options.map(str) : []
  if (options.length > 3) {
    push(ctx, 'too-many-choices', id, `A choice has at most 3 options; this has ${options.length}.`)
  }
  if (countWords(question, ctx.language) > 15) {
    push(ctx, 'line-too-long', id, `The question is longer than 15 words: "${question}"`)
  }
  checkOneSentence(ctx, question, id)
  checkText(ctx, question, id, true)
  for (const option of options) checkText(ctx, option, id, true)
}

function checkChecklist(ctx: Ctx, node: ElementNode): void {
  const id = idOf(node)
  checkText(ctx, str(node.props.name), id, true)
  const items = Array.isArray(node.props.items) ? node.props.items.map(str) : []
  for (const item of items) {
    if (countWords(item, ctx.language) > 15) {
      push(ctx, 'line-too-long', id, `This checklist item is longer than 15 words: "${item}"`)
    }
    checkOneSentence(ctx, item, id)
    checkText(ctx, item, id, true)
  }
}

function checkButton(ctx: Ctx, node: ElementNode): void {
  const id = idOf(node)
  checkText(ctx, str(node.props.label), id, true)
  for (const step of actionSteps(node.props.action)) {
    for (const [key, value] of Object.entries(step.params)) {
      // A URL is not reader-facing prose and may contain digits of its own.
      if (key === 'url') continue
      const dataParam = ['phone', 'amount', 'iban', 'reference', 'due', 'date'].includes(key)
      // The helper summary is shown to a helper with its dates written out (HelperOverlay).
      checkText(ctx, value, id, !dataParam, key === 'summary')
      if ((step.name === 'Pay' && key === 'due') || (step.name === 'Remind' && key === 'date')) {
        checkDate(ctx, value, id)
      }
    }
  }
}

function checkScreen(ctx: Ctx, node: ElementNode, index: number): void {
  const id = idOf(node)
  const picture = node.props.picture
  if (!isElement(picture) || !str(picture.props.keyword)) {
    push(ctx, 'missing-picture', id, 'Every screen needs a Picture with a simple English keyword.')
  }
  // A picture's label is its alternative text: the words a screen reader says for it.
  if (isElement(picture)) checkText(ctx, str(picture.props.label), id, true)
  const title = str(node.props.title)
  if (countWords(title, ctx.language) > 6) {
    push(ctx, 'title-too-long', id, `The title has more than 6 words. Make it shorter: "${title}"`)
  }
  checkText(ctx, title, id, true)

  const lines = asElements(node.props.lines)
  if (lines.length > 5) {
    push(ctx, 'too-many-lines', id, `A screen has at most 5 lines; this has ${lines.length}.`)
  }
  for (const line of lines) {
    switch (line.typeName) {
      case 'Line':
        checkLine(ctx, line)
        break
      case 'Fact':
        checkFact(ctx, line)
        break
      case 'Choice':
        checkChoice(ctx, line)
        break
      case 'Decision':
        checkPaths(ctx, line)
        break
      case 'Checklist':
        checkChecklist(ctx, line)
        break
    }
  }

  // A button the model put among the lines is still a button on the screen.
  const actions = [
    ...lines.filter((line) => line.typeName === 'BigButton'),
    ...asElements(node.props.actions),
  ]
  if (actions.length > 2) {
    push(ctx, 'too-many-buttons', id, `A screen has at most 2 buttons; this has ${actions.length}.`)
  }
  for (const action of actions) checkButton(ctx, action)
  if (ctx.letter) checkActions(ctx, ctx.letter, actions, index)
  checkLanguage(ctx, node)
}

/** Every button does one thing, and what it pays, calls or saves is printed in the letter. */
function checkActions(
  ctx: Ctx,
  letter: LetterContext,
  buttons: ElementNode[],
  index: number,
): void {
  const record = { ...letter, program: ctx.program, facts: ctx.facts }
  const readable = screenActions(ctx.program).filter((a) => a.index === index)
  for (const button of buttons) {
    const label = str(button.props.label)
    const same = readable.filter((a) => a.label === label)
    const problem =
      actionSteps(button.props.action).length !== 1
        ? 'A button runs exactly one action. Keep the most useful one.'
        : same.length === 0
          ? 'Write every value of this action as text in quotes.'
          : same.length > 1
            ? `Two buttons on this screen are called "${label}". Give each its own words.`
            : actionProblem(record, same[0]!)
    if (problem) push(ctx, 'button-not-backed', idOf(button), problem)
  }
}

/** The words of one screen, in the language the reader asked for. */
function checkLanguage(ctx: Ctx, node: ElementNode): void {
  const words: string[] = []
  const visit = (value: unknown, key = ''): void => {
    if (typeof value === 'string') {
      if (['text', 'title', 'label', 'question', 'name', 'options', 'items'].includes(key))
        words.push(value)
    } else if (Array.isArray(value)) value.forEach((item) => visit(item, key))
    else if (isElement(value) && value.typeName !== 'Picture')
      Object.entries(value.props).forEach(([k, v]) => visit(v, k))
  }
  visit(node)
  if (otherLanguage(words.join('. '), ctx.language))
    push(
      ctx,
      'wrong-language',
      idOf(node),
      `Write this screen in ${LANGUAGE_NAMES[ctx.language]}: its title, lines, labels, checklist and buttons.`,
    )
}

/** When one path of the letter closes another, the reader chooses before any of them is shown. */
function checkDecision(ctx: Ctx, letter: LetterContext, screens: ElementNode[]): void {
  const decisions = (screen: ElementNode | undefined): ElementNode[] =>
    asElements(screen?.props.lines).filter((line) => line.typeName === 'Decision')
  const all = screens.flatMap(decisions)
  if (letter.exclusive && !letter.choice && decisions(screens[0]).length === 0)
    push(
      ctx,
      'decide-first',
      'root',
      `The letter says "${letter.exclusive}". Put a Decision on the first screen, with one Path for each thing the reader can do, before anything else.`,
    )
  if (letter.choice?.kind === 'compare') {
    const last = decisions(screens.at(-1))[0]
    if (!last)
      push(
        ctx,
        'decide-first',
        'root',
        'End the comparison with a screen that holds the Decision, so the reader can choose.',
      )
    const offered = (letter.paths ?? []).filter((path) => path.kind !== 'compare')
    const same = last && pathsOf(last).every((p) => offered.some((o) => o.label === p.label))
    if (last && offered.length > 0 && (!same || pathsOf(last).length !== offered.length))
      push(
        ctx,
        'decide-first',
        idOf(last),
        `Offer the same paths as before: ${offered.map((o) => `Path("${o.label}", "${o.kind}")`).join(', ')}.`,
      )
  }
  // A path to appeal, and a comparison that offers one, say until when.
  if (letter.choice?.kind === 'appeal' || letter.choice?.kind === 'compare') {
    const ends = periodEnds(letter.text ?? '').filter((e) => OTHER_PURPOSE.test(e.sentence))
    const shown = screens
      .flatMap((screen) => asElements(screen.props.lines))
      .filter((line) => line.typeName === 'Fact' && line.props.kind === 'date')
      .map((line) => str(line.props.value))
    if (ends.length > 0 && !ends.some((e) => shown.includes(e.date)))
      push(
        ctx,
        'decide-first',
        'root',
        `Say until when: add a date Fact with the last day to appeal, ${ends[0]!.date}, to the screen about the appeal.`,
      )
  }
  if (letter.choice && letter.choice.kind !== 'compare')
    for (const decision of all)
      push(
        ctx,
        'decide-first',
        idOf(decision),
        `The reader has chosen "${letter.choice.label}". Remove this Decision and show the steps.`,
      )
}

function checkPaths(ctx: Ctx, node: ElementNode): void {
  const id = idOf(node)
  const question = str(node.props.question)
  const paths = asElements(node.props.paths)
  if (paths.length < 2 || paths.length > 3)
    push(ctx, 'too-many-choices', id, `A Decision has 2 or 3 paths; this has ${paths.length}.`)
  if (countWords(question, ctx.language) > 15)
    push(ctx, 'line-too-long', id, `The question is longer than 15 words: "${question}"`)
  checkOneSentence(ctx, question, id)
  checkText(ctx, question, id, true)
  for (const path of paths) checkText(ctx, str(path.props.label), id, true)
}

/**
 * Check a finished program against the Easy Read rules and the letter's facts.
 * `program` is the OpenUI Lang text; it is parsed with createParser here. `letter` adds the checks that need the
 * letter's own words: its buttons, and the choice it puts to the reader.
 */
export function checkEasyRead(
  program: string,
  facts: Fact[],
  language: Language,
  letter?: LetterContext,
): Violation[] {
  const result: ParseResult = getParser().parse(program)
  const ctx: Ctx = {
    program,
    letter,
    facts,
    language,
    allowed: allowedNumbers(facts),
    violations: [],
  }

  // A Screen the parser dropped for a missing picture is reported here, so repair can restore it.
  for (const error of result.meta.errors) {
    if (error.component === 'Screen' && error.path === '/picture') {
      push(ctx, 'missing-picture', error.statementId ?? 'root', error.message)
    }
  }

  if (result.root && result.root.typeName === 'Screens') {
    const screens = asElements(result.root.props.screens)
    if (letter) checkDecision(ctx, letter, screens)
    screens.forEach((screen, index) => checkScreen(ctx, screen, index))
  }
  return ctx.violations
}
