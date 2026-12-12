import { mergeStatements } from '@openuidev/lang-core'
import type { Letter } from '@shared/types'
import { payment } from '@shared/tasks'

export const steps = [
  'Write why you disagree.',
  'Add the parking fine number.',
  'Send the letter to the appeal address.',
]
export const checklistName = 'My appeal'
export function resumeAppeal(record: Letter) {
  return (
    steps.find((_, index) => !record.checklist[checklistName]?.[index]) ??
    'Check your appeal and mark it done.'
  )
}

export function choose(record: Letter, choice: Letter['choice']): Letter {
  const originalProgram = record.originalProgram ?? record.program
  const next = { ...record, choice, originalProgram, done: false }
  const ref = record.facts.find((f) => f.kind === 'reference' && /PCN number/i.test(f.label))?.value
  const address = record.facts.find((f) => f.kind === 'place' && /appeal/i.test(f.label))?.value
  const issue = record.facts.find((f) => f.kind === 'date' && /issue/i.test(f.label))?.value
  if (
    !issue ||
    !record.text?.includes('28 days') ||
    !ref ||
    !address ||
    !record.text?.includes(address) ||
    !record.text.includes(ref) ||
    !record.text.includes('paying closes the case')
  ) {
    return {
      ...next,
      program:
        'root = Screens([info])\ninfo = Screen(Picture("letter"), "Check this letter", [Line("Ask someone you trust for help.")])',
    }
  }
  const quote = JSON.stringify
  const help = `assist = BigButton("Ask a helper", @AskHelper(${quote('Please help me ' + (choice === 'appeal' ? 'appeal' : 'understand') + ' parking fine ' + ref + '.')}), Picture("person"))
finish = BigButton("I am done", @Done(), Picture("done"), "secondary")
number = Fact("reference", ${quote(ref)}, "Parking fine number")
stop = Line("Paying closes the case.", Picture("stop"))
timeLimit = Line("You have 28 days from the issue date.", Picture("clock"))
last = Screen(Picture("person"), "What to do", [number, Line("Ask someone you trust for help.")], [assist, finish], "todo")`
  let patch: string
  if (choice === 'appeal') {
    patch = `root = Screens([appeal, route, last])
appeal = Screen(Picture("write"), "Your appeal", [stop, number, todo], [assist], "todo")
todo = Checklist(${quote(checklistName)}, ${quote(steps)})
route = Screen(Picture("mail"), "Where to send it", [timeLimit, issued, address], [assist])
issued = Fact("date",${quote(issue)},"Issue date")
address = Fact("place", ${quote(address)}, "Appeal address")`
  } else if (choice === 'pay') {
    const active = payment({ ...next, program: originalProgram })
    patch = active
      ? `root = Screens([payChoice, last])
payChoice = Screen(Picture("pay"), "Check before paying", [stop, f3, f4, number], [b1], "warning")`
      : `root = Screens([closed, last])
closed = Screen(Picture("clock"), "Check the amount", [Line("Check the original notice before paying."),number], [assist], "warning")`
  } else if (choice === 'help') {
    patch = `root = Screens([compare, last])
compare = Screen(Picture("person"), "Compare your choices", [stop,Line("You can write to appeal instead."), timeLimit,number], [assist])`
  } else {
    patch = `root = Screens([decide, last])
decide = Screen(Picture("car"), "Parking fine", [stop,Line("Do not pay if you want to appeal."),decision], [], "warning")
decision = Choice("What do you want to do?", ["Pay", "Appeal", "Help me choose"])`
  }
  return { ...next, program: mergeStatements(originalProgram, patch + '\n' + help, 'root') }
}
