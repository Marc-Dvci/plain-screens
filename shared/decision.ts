import {
  createParser,
  isElementNode,
  mergeStatements,
  type ElementNode,
} from '@openuidev/lang-core'
import { getHeadlessLibrary } from './library-spec'
import { PATH_KINDS, type Letter, type PathChoice, type PathKind } from './types'

/** The choice a letter puts to the reader, read from the screens the model wrote. */

let parser: ReturnType<typeof createParser> | undefined
function screensOf(program: string): ElementNode[] {
  parser ??= createParser(getHeadlessLibrary().toJSONSchema(), 'Screens')
  const screens = parser.parse(program).root?.props.screens
  return Array.isArray(screens) ? screens.filter(isElementNode) : []
}

/** The paths of a Decision node: each one's words and what kind of step it is. */
export function pathsOf(decision: ElementNode): PathChoice[] {
  const paths = Array.isArray(decision.props.paths) ? decision.props.paths : []
  return paths.filter(isElementNode).flatMap(({ props }) => {
    const kind = props.kind as PathKind
    return typeof props.label === 'string' && PATH_KINDS.includes(kind)
      ? [{ label: props.label, kind }]
      : []
  })
}

/** The paths of the first Decision on the screens, or none. */
export function decisionPaths(program: string): PathChoice[] {
  for (const screen of screensOf(program)) {
    const lines = Array.isArray(screen.props.lines) ? screen.props.lines : []
    const decision = lines.find((line) => isElementNode(line) && line.typeName === 'Decision')
    if (decision) return pathsOf(decision as ElementNode)
  }
  return []
}

/**
 * The screens of the path the reader chose: the model's edit merged into the decision, listing only the screens the
 * edit wrote. A screen of the decision that the edit kept in its root would put the question back in front of the
 * answer. While the edit holds no complete screen yet, the program stays the one before.
 */
export function pathProgram(decision: string, edit: string): string {
  const merged = mergeStatements(decision, edit, 'root')
  const written = new Set(Array.from(edit.matchAll(/^\s*(\w+)\s*=/gm), (match) => match[1]!))
  const screens = screensOf(merged)
  const fresh = screens.filter((s) => !s.statementId || written.has(s.statementId))
  if (fresh.length === 0) return decision
  if (fresh.length === screens.length || fresh.some((s) => !s.statementId)) return merged
  return mergeStatements(
    merged,
    `root = Screens([${fresh.map((s) => s.statementId).join(', ')}])`,
    'root',
  )
}

/** The steps of the chosen path that the reader has not ticked yet, in order. */
export function openSteps(letter: Letter): string[] {
  if (!letter.choice) return []
  return screensOf(letter.program).flatMap((screen) =>
    (Array.isArray(screen.props.lines) ? screen.props.lines : [])
      .filter((line): line is ElementNode => isElementNode(line) && line.typeName === 'Checklist')
      .flatMap(({ props }) => {
        const ticks = letter.checklist[ticksKey(letter, String(props.name))] ?? []
        const items = Array.isArray(props.items) ? props.items.map(String) : []
        return items.filter((_, index) => !ticks[index])
      }),
  )
}

/** Ticks are kept per path: "My steps" of an appeal are not the steps of a payment. */
export function ticksKey(letter: Letter, name: string): string {
  return letter.choice ? `${letter.choice.label} · ${name}` : name
}
