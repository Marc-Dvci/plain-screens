import { createParser } from '@openuidev/lang-core'
import { EXAMPLE_PROGRAMS } from '@shared/prompts'
import { describe, expect, it } from 'vitest'
import { library } from '../library'
import { checkEasyRead } from '@shared/easyread'
import { EXAMPLE_FACTS } from '@shared/prompts'
import {
  appendAnswerScreens,
  completeStatements,
  dropStatements,
  mergeRepair,
  repairMessage,
  screenCount,
  unreadableDateFacts,
} from './pipeline'

const parser = createParser(library.toJSONSchema(), 'Screens')

function screenTitles(program: string): string[] {
  const root = parser.parse(program).root
  const screens = (root?.props.screens ?? []) as { props: { title?: string } }[]
  return screens.map((s) => s.props.title ?? '')
}

describe('mergeRepair', () => {
  it('replaces only the changed statement and stays parseable', () => {
    const merged = mergeRepair(EXAMPLE_PROGRAMS.energy, 'l3 = Line("Pay 47 euros soon.")')
    expect(merged).toContain('Pay 47 euros soon.')
    expect(merged).not.toContain('Pay 47 euros by the date shown.')
    expect(parser.parse(merged).meta.errors).toEqual([])
    expect(screenTitles(merged)).toHaveLength(3)
  })
})

describe('completeStatements', () => {
  const patch =
    'root = Screens([s1, s2, s3])\nl3 = Line("Pay 47 euros (by card) soon.", Picture("pay"))\n'

  it('keeps only complete statements, cutting at a line break outside strings and brackets', () => {
    expect(completeStatements('root = Screens([s1,')).toBe('')
    expect(completeStatements(patch.slice(0, 40))).toBe('root = Screens([s1, s2, s3])')
    expect(completeStatements(patch)).toBe(patch.slice(0, -1))
    expect(completeStatements('l1 = Line("a\nb"')).toBe('')
    expect(completeStatements('s1 = Screen(Picture("pay"), "Pay",\n[l1])\nl1')).toBe(
      's1 = Screen(Picture("pay"), "Pay",\n[l1])',
    )
  })

  it('a repair streamed in small chunks never takes a screen away from the reader', () => {
    for (let n = 1; n <= patch.length; n += 1) {
      const merged = mergeRepair(EXAMPLE_PROGRAMS.energy, completeStatements(patch.slice(0, n)))
      expect(screenTitles(merged)).toHaveLength(3)
    }
  })
})

describe('dropStatements', () => {
  it('removes a line that still shows an unknown number, and the screen stays', () => {
    const broken = mergeRepair(
      EXAMPLE_PROGRAMS.energy,
      'l3 = Line("Pay 99 euros now.", Picture("pay"))',
    )
    expect(checkEasyRead(broken, EXAMPLE_FACTS.energy, 'en').map((v) => v.code)).toContain(
      'number-not-in-letter',
    )
    const dropped = dropStatements(broken, ['l3'])
    expect(dropped).not.toContain('99 euros')
    expect(checkEasyRead(dropped, EXAMPLE_FACTS.energy, 'en')).toEqual([])
    expect(screenTitles(dropped)).toHaveLength(3)
  })

  it('never removes the root', () => {
    expect(dropStatements(EXAMPLE_PROGRAMS.energy, ['root'])).toBe(EXAMPLE_PROGRAMS.energy)
  })
})

describe('appendAnswerScreens', () => {
  const answer = `root = Screens([a1])
a1 = Screen(Picture("question"), "You asked", [al1])
al1 = Line("Here is the answer.")`

  it('inserts the answer after the current screen', () => {
    const merged = appendAnswerScreens(EXAMPLE_PROGRAMS.energy, answer, 0)
    expect(parser.parse(merged).meta.errors).toEqual([])
    expect(screenTitles(merged)).toEqual([
      'Pay your water bill',
      'You asked',
      'Questions about the bill?',
      'What to do',
    ])
  })

  it('appends at the end when the current screen is the last', () => {
    const merged = appendAnswerScreens(EXAMPLE_PROGRAMS.energy, answer, 2)
    expect(screenTitles(merged)).toHaveLength(4)
    expect(screenTitles(merged)[3]).toBe('You asked')
  })

  it('renames colliding statement names so the program stays valid', () => {
    const colliding = `root = Screens([a1])
a1 = Screen(Picture("question"), "You asked", [l1])
l1 = Line("An answer line.")`
    const merged = appendAnswerScreens(EXAMPLE_PROGRAMS.energy, colliding, 1)
    const result = parser.parse(merged)
    expect(result.meta.errors).toEqual([])
    expect(screenTitles(merged)).toHaveLength(4)
    // The original first line is untouched.
    expect(merged).toContain('Eastgate Water sent you this bill.')
    expect(merged).toContain('An answer line.')
  })
})

describe('repairMessage', () => {
  const v = (code: string, id: string) => ({ code, statementId: id, message: '' }) as never
  it('counts the sentences made shorter', () => {
    const before = [v('line-too-long', 'l1'), v('line-too-long', 'l2')]
    const after = [v('line-too-long', 'l2')]
    expect(repairMessage(before, after, 'en')).toBe('1 sentence was made shorter')
  })
  it('uses the plural form', () => {
    const before = [v('line-too-long', 'l1'), v('line-too-long', 'l2'), v('line-too-long', 'l3')]
    expect(repairMessage(before, [], 'en')).toBe('3 sentences were made shorter')
  })
  it('reports fixed numbers', () => {
    const before = [v('number-not-in-letter', 'f1')]
    expect(repairMessage(before, [], 'en')).toBe('1 number was fixed to match the letter')
  })
  it('names every kind of fix', () => {
    const before = [v('line-too-long', 'l1'), v('number-not-in-letter', 'f1'), v('all-caps', 's2')]
    expect(repairMessage(before, [], 'en')).toBe(
      '1 sentence was made shorter · 1 number was fixed to match the letter · The screens were made simpler',
    )
  })
  it('returns null when nothing was fixed', () => {
    const before = [v('line-too-long', 'l1')]
    expect(repairMessage(before, before, 'en')).toBeNull()
  })
})

describe('screenCount', () => {
  it('counts the screens of a program, and gives 0 for an answer with no screens', () => {
    expect(screenCount(EXAMPLE_PROGRAMS.energy)).toBe(3)
    expect(screenCount('')).toBe(0)
    expect(screenCount('Sorry, I cannot help with that.')).toBe(0)
  })
})

describe('unreadableDateFacts', () => {
  it('finds the date facts the app cannot write, and nothing else', () => {
    const program = mergeRepair(
      EXAMPLE_PROGRAMS.energy,
      'f9 = Fact("date", "2027-02-30", "Pay by")\nf8 = Fact("date", "soon", "Then")\nf7 = Fact("amount", "47 euros", "Pay")\ns1 = Screen(Picture("pay"), "Pay", [f9, f8, f7])',
    )
    expect(unreadableDateFacts(program).sort()).toEqual(['f8', 'f9'])
    expect(unreadableDateFacts(EXAMPLE_PROGRAMS.energy)).toEqual([])
  })
})
