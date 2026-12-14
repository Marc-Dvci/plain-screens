import {
  createParser,
  isElementNode,
  jsonToOpenUI,
  mergeStatements,
  type ElementNode,
} from '@openuidev/lang-core'
import { parseISODate } from '@shared/dates'
import { t } from '@shared/i18n'
import type { Language, Violation } from '@shared/types'
import { library } from '../library'

/**
 * Remove statements from the program, as OpenUI's edit mode does with `id = null`. Used for a statement that
 * still shows a number the letter does not contain after the repairs: the reader never sees that number.
 */
export function dropStatements(program: string, ids: string[]): string {
  const unique = [...new Set(ids)].filter((id) => id && id !== 'root')
  if (unique.length === 0) return program
  return mergeStatements(program, unique.map((id) => `${id} = null`).join('\n'), 'root')
}

/** Merge a repair patch (only the changed statements) into the program. */
export function mergeRepair(program: string, patch: string): string {
  return mergeStatements(program, patch, 'root')
}

/**
 * The part of a streaming patch whose statements are complete: everything up to the last line break that is
 * outside a string and outside brackets. A half-written `root = Screens([s1,` would otherwise replace the whole
 * list of screens for a moment, and the reader would see screens vanish and come back.
 */
export function completeStatements(patch: string): string {
  let depth = 0
  let inString = false
  let end = 0
  for (let i = 0; i < patch.length; i += 1) {
    const c = patch[i]
    if (inString) {
      if (c === '\\') i += 1
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === '(' || c === '[' || c === '{') depth += 1
    else if (c === ')' || c === ']' || c === '}') depth = Math.max(0, depth - 1)
    else if (c === '\n' && depth === 0) end = i
  }
  return patch.slice(0, end)
}

const parser = createParser(library.toJSONSchema(), 'Screens')

/**
 * The date facts whose value is not a real calendar day ("2027-02-30", "soon"). The app cannot write such a date
 * for the reader, and its digits were never checked against the letter, so after the repairs it is removed like an
 * unknown number.
 */
export function unreadableDateFacts(program: string): string[] {
  const ids: string[] = []
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(visit)
    else if (isElementNode(value)) {
      const { props } = value
      if (
        value.typeName === 'Fact' &&
        props.kind === 'date' &&
        !parseISODate(typeof props.value === 'string' ? props.value : '') &&
        value.statementId
      ) {
        ids.push(value.statementId)
      }
      Object.values(props).forEach(visit)
    }
  }
  visit(parser.parse(program).root)
  return [...new Set(ids)]
}

/** How many screens a program holds: 0 when it does not parse to `Screens`. */
export function screenCount(program: string): number {
  const root = parser.parse(program).root
  if (!root || root.typeName !== 'Screens' || !Array.isArray(root.props.screens)) return 0
  return root.props.screens.length
}

function renameStatements(node: ElementNode, prefix: string): void {
  if (node.statementId) {
    node.statementId = `${prefix}_${node.statementId}`
    node.componentId = node.statementId
  }
  for (const value of Object.values(node.props)) {
    if (isElementNode(value)) renameStatements(value, prefix)
    else if (Array.isArray(value)) {
      for (const item of value) if (isElementNode(item)) renameStatements(item, prefix)
    }
  }
}

/**
 * Append the screens of an answer after the current one. Both programs are
 * parsed, the answer's screens are spliced into the main tree with fresh
 * statement names, and the tree is serialised back to OpenUI Lang.
 */
export function appendAnswerScreens(
  mainText: string,
  answerText: string,
  afterIndex: number,
): string {
  const main = parser.parse(mainText).root
  const answer = parser.parse(answerText).root
  if (!main || !answer || main.typeName !== 'Screens' || answer.typeName !== 'Screens') {
    return mainText
  }
  const mainScreens = Array.isArray(main.props.screens) ? (main.props.screens as ElementNode[]) : []
  const answerScreens = Array.isArray(answer.props.screens)
    ? (answer.props.screens as ElementNode[])
    : []
  if (answerScreens.length === 0) return mainText

  const prefix = `q${Date.now().toString(36)}`
  answerScreens.forEach((node, index) => renameStatements(node, `${prefix}_${index}`))
  const at = Math.min(Math.max(afterIndex + 1, 0), mainScreens.length)
  mainScreens.splice(at, 0, ...answerScreens)
  main.props.screens = mainScreens
  return jsonToOpenUI(main, library)
}

/** A plain sentence about what the repair fixed, e.g. "2 sentences were made shorter". */
export function repairMessage(
  before: Violation[],
  after: Violation[],
  language: Language,
): string | null {
  const fixed = before.filter(
    (b) => !after.some((a) => a.code === b.code && a.statementId === b.statementId),
  )
  if (fixed.length === 0) return null
  const count = (codes: string[]): number => fixed.filter((v) => codes.includes(v.code)).length
  const sentences = count(['line-too-long', 'one-sentence'])
  const titles = count(['title-too-long'])
  const numbers = count(['number-not-in-letter'])
  // Every kind of fix is named, so a number fixed beside a shorter sentence is not hidden.
  const parts: string[] = []
  if (sentences > 0)
    parts.push(
      sentences === 1
        ? t(language, 'fixedSentencesOne')
        : t(language, 'fixedSentences', { n: sentences }),
    )
  if (titles > 0)
    parts.push(
      titles === 1 ? t(language, 'fixedTitlesOne') : t(language, 'fixedTitles', { n: titles }),
    )
  if (numbers > 0)
    parts.push(
      numbers === 1 ? t(language, 'fixedNumbersOne') : t(language, 'fixedNumbers', { n: numbers }),
    )
  if (sentences + titles + numbers < fixed.length) parts.push(t(language, 'fixedGeneral'))
  return parts.join(' · ')
}
