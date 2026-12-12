import { createParser, isElementNode, type ElementNode } from '@openuidev/lang-core'
import { getHeadlessLibrary } from './library-spec'
import type { Fact } from './types'

/** Flatten an action AST (a single @step or Action([...])) into named string params. */
export function actionSteps(ast: unknown): { name: string; params: Record<string, string> }[] {
  if (typeof ast !== 'object' || ast === null) return []
  const node = ast as {
    k?: string
    name?: string
    args?: unknown[]
    mappedProps?: Record<string, unknown>
  }
  if (node.k !== 'Comp') return []
  if (node.name === 'Action') {
    const list = node.args?.[0] as { k?: string; els?: unknown[] } | undefined
    return list?.k === 'Arr' ? (list.els ?? []).flatMap(actionSteps) : []
  }
  const params: Record<string, string> = {}
  for (const [key, value] of Object.entries(node.mappedProps ?? {})) {
    const v = value as { k?: string; v?: unknown }
    if (v.k === 'Str' && typeof v.v === 'string') params[key] = v.v
  }
  return [{ name: node.name ?? '', params }]
}

export interface ScreenAction {
  label: string
  name: string
  params: Record<string, string>
  facts: Fact[]
  index: number
}

let last: { program: string; actions: ScreenAction[] } | undefined
let parser: ReturnType<typeof createParser> | undefined
const nodes = (list: unknown): ElementNode[] =>
  Array.isArray(list) ? list.filter(isElementNode) : []

/** Only literal, single actions reachable from the displayed root can authorize a helper. */
export function screenActions(program: string): ScreenAction[] {
  if (last?.program === program) return last.actions
  parser ??= createParser(getHeadlessLibrary().toJSONSchema(), 'Screens')
  const result = parser.parse(program)
  const actions: ScreenAction[] = []
  for (const [index, screen] of nodes(result.root?.props.screens).entries()) {
    const lines = nodes(screen.props.lines)
    const facts = lines.filter((n) => n.typeName === 'Fact').map((n) => n.props as unknown as Fact)
    for (const node of [...lines, ...nodes(screen.props.actions)]) {
      if (node.typeName !== 'BigButton') continue
      const ast = node.props.action as { args?: { k: string }[] } | undefined
      if (!ast?.args?.every((arg) => arg.k === 'Str')) continue
      const steps = actionSteps(ast)
      if (steps.length === 1)
        actions.push({ ...steps[0]!, facts, index, label: String(node.props.label) })
    }
  }
  last = { program, actions }
  return actions
}
