import { describe, expect, it } from 'vitest'
import { decisionPaths, openSteps, pathProgram, ticksKey } from './decision'
import { checkEasyRead, type LetterContext } from './easyread'
import { chooseSystemPrompt, freePrefix, repairSystemPrompt, screensSystemPrompt } from './prompts'
import { reminder, sourceFor } from './tasks'
import type { Fact, Letter, PathChoice } from './types'

const exclusive = 'If you pay the penalty you lose the right to challenge it'
const text = `Harbour Council Parking Services
Penalty Charge Notice number: HB7702 4416
The penalty is 70 euros. If we receive your payment by 23 December 2026 we will accept a reduced amount of 35 euros.
If you think this notice is wrong, write to Harbour Council Appeals, Quay Street, Galway before 6 January 2027.
${exclusive}. You can pay online at www.harbourcouncil.example/pay or call 020 913 4400.`
const facts: Fact[] = [
  { kind: 'reference', value: 'HB7702 4416', label: 'Notice number' },
  { kind: 'amount', value: '70 euros', label: 'Full penalty' },
  { kind: 'amount', value: '35 euros', label: 'Reduced penalty' },
  { kind: 'date', value: '2026-12-23', label: 'Pay the reduced amount by' },
  { kind: 'date', value: '2027-01-06', label: 'Challenge by' },
  { kind: 'place', value: 'Harbour Council Appeals, Quay Street, Galway', label: 'Write to' },
  { kind: 'phone', value: '020 913 4400', label: 'Phone' },
]
const PAY: PathChoice = { label: 'Pay the fine', kind: 'pay' }
const APPEAL: PathChoice = { label: 'Challenge the fine', kind: 'appeal' }
const COMPARE: PathChoice = { label: 'Help me choose', kind: 'compare' }
const letter = (choice?: PathChoice): LetterContext => ({
  text,
  kind: 'fine',
  deadlines: [
    { date: '2026-12-23', label: 'Pay' },
    { date: '2027-01-06', label: 'Challenge' },
  ],
  exclusive,
  choice,
  paths: [PAY, APPEAL, COMPARE],
})
const decision = `root = Screens([s1, s2])
s1 = Screen(Picture("car"), "Parking fine: you choose", [l1, d1], [], "warning")
l1 = Line("If you pay, you cannot challenge the fine.", Picture("stop"))
d1 = Decision("What do you want to do?", [Path("Pay the fine", "pay"), Path("Challenge the fine", "appeal"), Path("Help me choose", "compare")])
s2 = Screen(Picture("person"), "What to do", [l2], [b1], "todo")
l2 = Line("You can ask someone you trust first.")
b1 = BigButton("Ask a helper", @AskHelper("Please help me choose."))`
const payEdit = `root = Screens([p1])
p1 = Screen(Picture("pay"), "Pay the fine", [p2, p3, p4], [p5], "todo")
p2 = Line("Paying ends your right to challenge it.", Picture("stop"))
p3 = Fact("amount", "35 euros", "You pay")
p4 = Fact("date", "2026-12-23", "Pay by this day")
p5 = BigButton("Pay now", @Pay("35 euros", "HB7702 4416", "", "www.harbourcouncil.example/pay", "2026-12-23"), Picture("pay"))`
const codes = (program: string, choice?: PathChoice): string[] =>
  checkEasyRead(program, facts, 'en', letter(choice)).map((v) => v.code)

describe('a letter where one path closes another', () => {
  it('passes when the first screen asks the reader to choose', () => {
    expect(codes(decision)).toEqual([])
    expect(decisionPaths(decision)).toEqual([PAY, APPEAL, COMPARE])
  })
  it('is sent back when a path comes before the choice, and its payment button is refused', () => {
    expect(codes(payEdit)).toEqual(['decide-first', 'button-not-backed'])
  })
  it('gives the payment button to the path that pays, and to no other', () => {
    expect(codes(payEdit, PAY)).toEqual([])
    expect(codes(payEdit, APPEAL)).toEqual(['button-not-backed'])
  })
  it('ends a comparison on the same paths', () => {
    const compare = (paths: string): string => `root = Screens([c1, c2])
c1 = Screen(Picture("pay"), "If you pay", [Line("You cannot challenge the fine.")])
c2 = Screen(Picture("question"), "What to do", [d2])
d2 = Decision("What do you want to do?", [${paths}])`
    const same = 'Path("Pay the fine", "pay"), Path("Challenge the fine", "appeal")'
    expect(codes(compare(same), COMPARE)).toEqual([])
    expect(codes(compare(`${same}, Path("Do nothing", "other")`), COMPARE)).toEqual([
      'decide-first',
    ])
    expect(codes(payEdit.replace('[p5]', '[]'), COMPARE)).toContain('decide-first')
  })
})

describe('the last day to appeal', () => {
  const text =
    'Date of issue: 10 December 2026\nYou can appeal within 28 days of the date of issue.\nPaying closes the case.'
  const letter = { text, kind: 'fine' as const, deadlines: [], exclusive: 'Paying closes the case' }
  const dates = ['2026-12-10', '2027-01-07'].map((value) => ({
    kind: 'date' as const,
    value,
    label: 'Day',
  }))
  const given = [...dates, { kind: 'reference' as const, value: '28 days', label: 'Time' }]
  const screen = (fact: string, button = ''): string => `root = Screens([p1])
p1 = Screen(Picture("mail"), "Send your appeal", [l9${fact ? ', f9' : ''}], [${button ? 'b9' : ''}])
l9 = Line("Write why you disagree.")
${fact}
${button}`
  const last = 'f9 = Fact("date", "2027-01-07", "Send your appeal by")'
  const first = 'f9 = Fact("date", "2026-12-10", "Appeal within 28 days of this date")'
  const remind = (date: string): string =>
    `b9 = BigButton("Add to my calendar", @Remind("${date}", "Last day to appeal"))`
  const found = (program: string): string[] =>
    checkEasyRead(program, given, 'en', { ...letter, choice: APPEAL }).map((v) => v.message)
  const record = (program: string) => ({ ...letter, program, facts: given, choice: APPEAL })
  const today = new Date(2026, 11, 10)

  it('is asked for when the appeal does not say until when', () => {
    expect(found(screen(''))).toEqual([expect.stringContaining('2027-01-07')])
    expect(found(screen(last))).toEqual([])
  })
  it('takes the place of the day the period starts', () => {
    expect(found(screen(first))).toEqual([
      expect.stringContaining('the last day to appeal, 2027-01-07'),
      expect.stringContaining('2026-12-10 is the day the letter was written'),
    ])
  })
  it('goes to the calendar; the day the letter was written does not, even on that day', () => {
    expect(reminder(record(screen(last, remind('2027-01-07'))), undefined, today)?.date).toBe(
      '2027-01-07',
    )
    const wrong = record(screen(first, remind('2026-12-10')))
    expect(reminder(wrong, undefined, today)).toBeUndefined()
  })
  it('points at the sentence that gives the period', () => {
    const span = sourceFor(record(screen(last)), { kind: 'date', value: '2027-01-07' })!
    expect(text.slice(span.start, span.end)).toBe(
      'You can appeal within 28 days of the date of issue',
    )
  })
})

describe('pathProgram', () => {
  it('shows only the screens the edit wrote', () => {
    const kept = payEdit.replace('Screens([p1])', 'Screens([s1, p1])')
    for (const edit of [payEdit, kept]) {
      const program = pathProgram(decision, edit)
      expect(program).toContain('Pay now')
      expect(program).not.toContain('Decision(')
      expect(decisionPaths(program)).toEqual([])
    }
  })
  it('keeps the decision until the edit holds a screen', () => {
    expect(pathProgram(decision, '')).toBe(decision)
    expect(pathProgram(decision, 'root = Screens([p1])')).toBe(decision)
  })
})

describe('prompts', () => {
  it('ask for a decision only when the letter closes one path with another', () => {
    expect(screensSystemPrompt('en', facts)).not.toContain('The reader must choose first')
    expect(screensSystemPrompt('en', facts, { exclusive })).toContain(exclusive)
    expect(repairSystemPrompt('en', facts, { exclusive, choice: PAY })).toContain(
      'chose "Pay the fine"',
    )
  })
  it('name the new statements with a letter the program does not use', () => {
    expect(freePrefix(decision)).toBe('p')
    expect(freePrefix(decision + '\np1 = Path("Pay", "pay")')).toBe('q')
    const prompt = chooseSystemPrompt('en', facts, APPEAL, decision + '\np1 = Line("Pay.")')
    expect(prompt).toContain('root = Screens([q1, q2, q3])')
    expect(prompt).toContain('Write no @Pay button')
  })
})

describe('openSteps', () => {
  const program = `root = Screens([p1])
p1 = Screen(Picture("write"), "Challenge the fine", [p2])
p2 = Checklist("My steps", ["Write why you disagree.", "Post the letter."])`
  const record = { program, choice: APPEAL, checklist: {} } as unknown as Letter
  it('lists the steps the reader has not ticked, on the path they chose', () => {
    expect(openSteps(record)).toEqual(['Write why you disagree.', 'Post the letter.'])
    const ticked = { ...record, checklist: { [ticksKey(record, 'My steps')]: [true] } }
    expect(openSteps(ticked)).toEqual(['Post the letter.'])
    expect(openSteps({ ...record, checklist: { 'My steps': [true] } })).toHaveLength(2)
    expect(openSteps({ ...record, choice: undefined })).toEqual([])
  })
})
