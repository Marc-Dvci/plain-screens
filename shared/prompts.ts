import { generateSystemPrompt } from '@openuidev/lang-core'
import { getHeadlessLibrary } from './library-spec'
import type { Fact, Language, PathChoice, Violation } from './types'

/**
 * Every prompt the app sends. The system prompt is generated from the library
 * with generateSystemPrompt, so the model reads the rules from the components'
 * own schemas and descriptions. The preamble adds who the reader is and the facts of the letter.
 */

const LANGUAGE_ENGLISH: Record<Language, string> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  ar: 'Arabic',
  uk: 'Ukrainian',
  pl: 'Polish',
  pt: 'Portuguese',
}

/** The same instruction in the reader's language, next to the request: the examples in the prompt are in English. */
const WRITE_IN: Record<Language, string> = {
  en: 'Write every word the reader sees in English.',
  fr: 'Écrivez en français chaque mot que la personne lit.',
  es: 'Escriba en español cada palabra que la persona lee.',
  de: 'Schreiben Sie jedes Wort, das die Person liest, auf Deutsch.',
  ar: 'اكتب كل كلمة يقرؤها الشخص باللغة العربية.',
  uk: 'Пишіть українською кожне слово, яке читає людина.',
  pl: 'Napisz po polsku każde słowo, które czyta ta osoba.',
  pt: 'Escreva em português cada palavra que a pessoa lê.',
}

export const EXTRACT_SYSTEM = `You read letters for people who find reading hard. Return ONLY a JSON object, no markdown fence, with these keys:
- "text": the full words of the letter, copied exactly, numbers as printed.
- "language": the language of the letter, one of "en", "fr", "es", "de", "ar", "uk", "pl", "pt".
- "sender": the organisation or person who sent the letter.
- "kind": one of "bill", "appointment", "school", "fine", "other".
- "facts": an array of { "kind", "value", "label" }. kind is "amount", "date", "time", "place", "phone", "person" or "reference". Copy every value exactly from the letter: amounts as digits with the currency word ("84 euros"), dates as YYYY-MM-DD, times as HH:MM, phone numbers, IBAN and references as printed. label is a short plain phrase like "You must pay" or "Pay by this day". Include EVERY number the reader must act on: every amount (full and discounted), every date (appointment, due date, discount deadline, return-by date), every time, phone number, reference, IBAN, room number, every postal address the reader must send something to (as a "place" fact, copied in full with its postal code), every duration the reader needs, even written in words (as a "reference" fact copied as printed, like "about thirty minutes"), and every day-count period like "14 days" or "28 days" (as a "reference" fact). If the letter says "pay within 14 days for a discount", include both the "14 days" reference fact and the discount deadline as a date fact.
- "deadlines": an array of { "date": "YYYY-MM-DD", "label" } for EVERY date something must be done by, including due dates, discount deadlines, return-by dates and last days to appeal. The date of the letter or of its issue is never a deadline.
- "exclusive": when the letter says that taking one path closes another for the reader (paying a fine ends the right to appeal it, signing an offer ends the right to refuse it), the sentence or clause that says so, copied word for word. Otherwise "". A letter that only asks for one thing has "".
Never invent a number. Every digit in a fact must appear in the letter.`

/**
 * The three examples shown to the model: a water bill, a clinic appointment, a school form. Their senders and
 * numbers differ from the four example letters the app ships, so a recorded run is the model reading that letter.
 */
export const EXAMPLE_PROGRAMS: Record<'energy' | 'appointment' | 'school', string> = {
  energy: `root = Screens([s1, s2, s3])
s1 = Screen(Picture("pay"), "Pay your water bill", [l1, f1, f2], [b1], "todo")
l1 = Line("Eastgate Water sent you this bill.", Picture("letter"))
f1 = Fact("amount", "47 euros", "You must pay")
f2 = Fact("date", "2026-03-02", "Pay by this day")
b1 = BigButton("Pay now", @Pay("47 euros", "5566778899", "IE45 BOFI 9000 0112 3456 78", "https://pay.eastgate-water.example", "2026-03-02"), Picture("pay"), "primary")
s2 = Screen(Picture("phone"), "Questions about the bill?", [l2, f3], [b2])
l2 = Line("Call us if something is wrong.", Picture("phone"))
f3 = Fact("phone", "020 913 2200", "Customer service")
b2 = BigButton("Call Eastgate Water", @Call("020 913 2200", "Eastgate Water"), Picture("phone"))
s3 = Screen(Picture("done"), "What to do", [l3, l4], [b3, b4], "todo")
l3 = Line("Pay 47 euros by the date shown.", Picture("pay"))
l4 = Line("Then mark this letter done.", Picture("done"))
b3 = BigButton("Ask a helper", @AskHelper("I must pay 47 euros for my water bill by 2026-03-02."), Picture("person"))
b4 = BigButton("I am done", @Done(), Picture("done"), "secondary")`,

  appointment: `root = Screens([s1, s2, s3])
s1 = Screen(Picture("doctor"), "Your clinic appointment", [l1, f1, f2, f3], [b1], "info")
l1 = Line("Meadow Clinic sent you this letter.", Picture("letter"))
f1 = Fact("date", "2026-04-14", "Your appointment")
f2 = Fact("time", "14:15", "At this time")
f3 = Fact("place", "Room 3", "Go to this room")
b1 = BigButton("Add to my calendar", @Remind("2026-04-14", "Clinic appointment"), Picture("calendar"))
s2 = Screen(Picture("bag"), "What to bring", [check1], [], "todo")
check1 = Checklist("Bring these things", ["This letter", "Your bank card", "Your glasses"])
s3 = Screen(Picture("phone"), "What to do", [l2, f4], [b2, b3], "todo")
l2 = Line("Call us if you cannot come.", Picture("phone"))
f4 = Fact("phone", "020 911 7788", "Phone to change the day")
b2 = BigButton("Call the clinic", @Call("020 911 7788", "Meadow Clinic"), Picture("phone"))
b3 = BigButton("I am done", @Done(), Picture("done"), "secondary")`,

  school: `root = Screens([s1, s2, s3])
s1 = Screen(Picture("school"), "School trip to a museum", [l1, f1, f2], [b1], "info")
l1 = Line("Oakfield School sent this form.", Picture("letter"))
f1 = Fact("amount", "8 euros", "The trip costs")
f2 = Fact("date", "2026-05-20", "Return the form by")
b1 = BigButton("Add to my calendar", @Remind("2026-05-20", "Return the museum trip form"), Picture("calendar"))
s2 = Screen(Picture("write"), "What to do", [check1, l2], [b2], "todo")
check1 = Checklist("Do these things", ["Sign the form", "Pay 8 euros", "Put the form in the school bag"])
l2 = Line("Your child cannot go without the form.", Picture("warning"))
b2 = BigButton("Ask a helper", @AskHelper("I must sign the museum trip form and pay 8 euros."), Picture("person"))
s3 = Screen(Picture("question"), "Any questions?", [c1], [b3])
c1 = Choice("Do you need help with the form?", ["Yes, help me", "No, I am fine"])
b3 = BigButton("I am done", @Done(), Picture("done"), "secondary")`,
}

/** Facts matching the examples, so tests can check the examples like real answers. */
export const EXAMPLE_FACTS: Record<'energy' | 'appointment' | 'school', Fact[]> = {
  energy: [
    { kind: 'amount', value: '47 euros', label: 'You must pay' },
    { kind: 'date', value: '2026-03-02', label: 'Pay by this day' },
    { kind: 'phone', value: '020 913 2200', label: 'Customer service' },
    { kind: 'reference', value: '5566778899', label: 'Payment number' },
    { kind: 'reference', value: 'IE45 BOFI 9000 0112 3456 78', label: 'Bank account' },
  ],
  appointment: [
    { kind: 'date', value: '2026-04-14', label: 'Your appointment' },
    { kind: 'time', value: '14:15', label: 'At this time' },
    { kind: 'place', value: 'Room 3', label: 'Go to this room' },
    { kind: 'phone', value: '020 911 7788', label: 'Phone to change the day' },
  ],
  school: [
    { kind: 'amount', value: '8 euros', label: 'The trip costs' },
    { kind: 'date', value: '2026-05-20', label: 'Return the form by' },
  ],
}

function factsBlock(facts: Fact[]): string {
  return JSON.stringify(facts, null, 1)
}

function easyReadPreamble(language: Language, facts: Fact[]): string {
  const name = LANGUAGE_ENGLISH[language]
  return `You write Easy Read screens for people who find reading hard: people with a learning disability, people with low literacy, people with dyslexia or aphasia, older people, and people reading a second language. Follow Easy Read practice (Inclusion Europe "Information for all", Mencap): one idea per screen, short sentences, a picture beside every idea, numbers as digits, no jargon.

Write every word the reader sees in ${name}. Picture keywords stay simple English words: they search a pictogram library.

Use ONLY these facts, copied from the letter. Every number you write (amount, date, phone number, reference, IBAN) must come from these facts. Never invent a number, a name or a date.
Facts:
${factsBlock(facts)}

Rules for the screens:
- The first screen carries the main message. The last screen is titled "What to do" (in ${name}) and carries the actions.
- One idea per screen. Title of at most 6 words. At most 5 lines per screen.
- Each Line is ONE short sentence of at most 15 words. A second idea goes on its own Line.
- Every Screen has a Picture with one simple English keyword.
- Leave out what the reader does not need to act on (billing periods, legal small print, the date of the letter).
- A date is always its own Fact, never part of a Line, title, checklist item or choice.
- A @Remind or @Pay date is a deadline or appointment from the facts, never the date of the letter. When the letter gives a period ("within 28 days of the date of issue"), look for its last day among the date facts (its label starts with "Last day, counted") and use that day. When no fact gives the last day, write the period in a Line and add no reminder for it.
- Dates as YYYY-MM-DD in Fact values, @Remind and @Pay. The app writes the date for the reader and adds relative hints like "in 12 days": never write weekday names or day counts yourself.
- Never write "today", "tomorrow" or "yesterday": the reader may open the screens on any day. Show the date as a Fact instead. A period the letter gives keeps its starting point: "within 28 days of the date on the letter", never "28 days from today".
- Keep every condition the letter puts on an instruction. If the letter says "Do not pay if you intend to appeal", write "If you want to appeal, do not pay." Never turn a conditional instruction into an order, and never leave out what happens when the reader does nothing.
- Amounts as digits with the currency word, like "84 euros".
- No abbreviations (write "Doctor", not "Dr."), no ALL-CAPS words, no jargon.
- When the letter or a fact's label uses initials, like "PCN" or "VAT", write what they mean in plain words, like "fine number" or "tax".
- A Choice has at most 3 short options. A screen has at most 2 BigButtons.
- Name every statement (root, s1, s2, l1, f1, b1, ...). root = Screens([...]) lists the screens in reading order. Prefer named statements over inline components.
- A button runs exactly one action: @Call, @Pay, @Remind, @AskHelper or @Done. Show the amount and the date of a @Pay, and the date of a @Remind, as Facts on the same screen as the button. @Pay takes amount, reference, iban, url, due in that order; copy them from the letter and use "" for a value the letter does not give.`
}

const PROMPT_FLAGS = { toolCalls: false, bindings: false, builtinFunctions: false } as const

const DECISION_EXAMPLE = `root = Screens([s1, s2])
s1 = Screen(Picture("bus"), "Bus fine: you choose", [l1, l2, d1], [], "warning")
l1 = Line("Eastgate Buses says you had no ticket.", Picture("letter"))
l2 = Line("If you pay, you can no longer dispute the fine.", Picture("stop"))
d1 = Decision("What do you want to do?", [Path("Pay the fine", "pay"), Path("Dispute the fine", "appeal"), Path("Help me choose", "compare")])
s2 = Screen(Picture("person"), "What to do", [l3], [b1], "todo")
l3 = Line("You can ask someone you trust first.", Picture("person"))
b1 = BigButton("Ask a helper", @AskHelper("I got a bus fine. I can pay it or dispute it. Please help me choose."), Picture("person"))`

const DISPUTE_EXAMPLE = `root = Screens([p1, p2, p3])
p1 = Screen(Picture("write"), "Dispute the fine", [p4, p5], [], "todo")
p4 = Line("Do not pay if you want to dispute the fine.", Picture("stop"))
p5 = Checklist("My steps", ["Write why you disagree.", "Write the fine number on your letter.", "Post the letter."])
p2 = Screen(Picture("mail"), "Where to send it", [p6, p7, p8], [p9])
p6 = Fact("reference", "55120", "Fine number")
p7 = Fact("place", "Eastgate Buses, PO Box 12, Eastgate", "Send your letter here")
p8 = Fact("date", "2026-04-02", "It must arrive by")
p9 = BigButton("Add to my calendar", @Remind("2026-04-02", "Last day to dispute the bus fine"), Picture("calendar"))
p3 = Screen(Picture("person"), "What to do", [p10], [p11, p12], "todo")
p10 = Line("Someone you trust can read your letter.", Picture("person"))
p11 = BigButton("Ask a helper", @AskHelper("I want to dispute bus fine 55120. My letter must arrive by 2026-04-02."), Picture("person"))
p12 = BigButton("I am done", @Done(), Picture("done"), "secondary")`

const COMPARE_EXAMPLE = `root = Screens([p1, p2, p3])
p1 = Screen(Picture("pay"), "If you pay the fine", [p4, p5, p6], [], "info")
p4 = Fact("amount", "40 euros", "You pay")
p5 = Fact("date", "2026-03-12", "Pay by this day")
p6 = Line("You can no longer dispute the fine.", Picture("stop"))
p2 = Screen(Picture("write"), "If you dispute the fine", [p7, p8], [], "info")
p7 = Line("You write to Eastgate Buses and say why.", Picture("mail"))
p8 = Fact("date", "2026-04-02", "Your letter must arrive by")
p3 = Screen(Picture("question"), "What to do", [p9], [p10], "todo")
p9 = Decision("What do you want to do?", [Path("Pay the fine", "pay"), Path("Dispute the fine", "appeal")])
p10 = BigButton("Ask a helper", @AskHelper("I got a bus fine. Paying costs 40 euros and ends my right to dispute it. Please help me choose."), Picture("person"))`

/** What the prompt adds when one path of the letter closes another: first the decision, then one path at a time. */
function decisionRules(exclusive: string | undefined, path: PathChoice | undefined): string {
  if (path) return pathRules(path, 'p')
  if (!exclusive) return ''
  return `

The reader must choose first. The letter says: "${exclusive}"
- Write exactly two screens. Screen 1 says in one or two Lines what the letter is and what choosing a path ends, then holds one Decision.
- The Decision has one Path for each thing the letter lets the reader do, and a last Path of kind "compare" that offers help to choose. At most 3 paths.
- Screen 2 is the "What to do" screen with one @AskHelper button.
- Write no amount to pay, no @Pay button and no steps of any path. The app asks you for them once the reader has chosen.

Example for another letter:

${DECISION_EXAMPLE}`
}

/**
 * Edit mode replaces statements by name, so the new screens need names the program does not use yet: the first of
 * these letters that no statement starts with.
 */
export function freePrefix(program: string): string {
  const used = new Set(
    Array.from(program.matchAll(/^\s*([a-z])\w*\s*=/gim), (m) => m[1]!.toLowerCase()),
  )
  return [...'pqnmtkvwxyz'].find((letter) => !used.has(letter)) ?? 'new'
}

/** An example with its p1, p2, p3 written under the names the new statements must use. */
function renamed(example: string, prefix: string): string {
  return example.replace(/(?<![\w"])p(\d+)(?!\w)/g, `${prefix}$1`)
}

function pathRules(path: PathChoice, prefix: string): string {
  const chosen = `

The reader has read the decision and chose "${path.label}". Write the screens of this path only, in edit mode:
- Start with root = Screens([...]). It lists only the new screens, and none of the screens that were there before.
- Name every new statement ${prefix}1, ${prefix}2, ${prefix}3 and so on. Every other name is taken.`
  if (path.kind === 'compare')
    return `${chosen}
- Write one screen for each path: what the reader does, what it costs, until when, and what it ends. Use Facts for the amount and the dates. For a period like "28 days", show its last day from the facts as a date Fact.
- Say only what the letter says about each path. Do not say which one is better, easier or faster.
- The last screen asks the question again with a new Decision: the same paths in the same words, without the "compare" path.
- Write no @Pay button: the reader has not chosen to pay.

Example for another letter:

${renamed(COMPARE_EXAMPLE, prefix)}`
  return `${chosen}
- Screen 1 tells the reader what to do first, and keeps the warning the letter gives about this path ("Paying closes the case."). Do not write that the reader chose this path or must take it.
- Give the steps in order as one Checklist of 2 to 5 items, when the path takes more than one step.
- Always show until when: the last day as a date Fact. Only when no date fact gives the last day of a period like "28 days", show the period as a reference Fact together with the date it starts from.
- Show the rest the path needs as Facts: the reference to quote, the address or the phone number. Leave out everything about the other paths.
- The last screen is "What to do", with @AskHelper and @Done. The helper summary says what the reader chose, the reference and the deadline.${
    path.kind === 'pay'
      ? '\n- Put the amount, its deadline and the @Pay button on the same screen.'
      : '\n- Put a @Remind button for the last day on the screen that shows it.\n- Write no @Pay button: the reader has not chosen to pay.'
  }

Example for another letter, where the reader chose "Dispute the fine":

${renamed(DISPUTE_EXAMPLE, prefix)}`
}

/** What the letter says about choosing, and what the reader chose: the same for a first answer, a repair and a question. */
export interface DecisionState {
  exclusive?: string
  choice?: PathChoice
}

/** System prompt for /api/screens: the library rulebook plus the reader and the facts. */
export function screensSystemPrompt(
  language: Language,
  facts: Fact[],
  decision: DecisionState = {},
): string {
  return generateSystemPrompt({
    library: getHeadlessLibrary().toSpec(),
    promptOptions: {
      ...PROMPT_FLAGS,
      preamble: easyReadPreamble(language, facts) + decisionRules(decision.exclusive, undefined),
      examples: [
        `Example 1 — an energy bill:\n\n${EXAMPLE_PROGRAMS.energy}`,
        `Example 2 — a doctor's appointment:\n\n${EXAMPLE_PROGRAMS.appointment}`,
        `Example 3 — a school form:\n\n${EXAMPLE_PROGRAMS.school}`,
      ],
    },
  })
}

export function screensUserMessage(text: string, language: Language): string {
  return `Here is the letter:\n\n${text}\n\n${writeIn(language)} Answer with the OpenUI Lang program only.`
}

function writeIn(language: Language): string {
  return language === 'en'
    ? WRITE_IN.en
    : `The examples above are in English, and the letter may be in another language: the screens are in ${LANGUAGE_ENGLISH[language]}. ${WRITE_IN[language]}`
}

/** System prompt for /api/choose: edit mode, the screens of the path the reader chose. */
export function chooseSystemPrompt(
  language: Language,
  facts: Fact[],
  path: PathChoice,
  program: string,
): string {
  return generateSystemPrompt({
    library: getHeadlessLibrary().toSpec(),
    promptOptions: {
      ...PROMPT_FLAGS,
      editMode: true,
      preamble: easyReadPreamble(language, facts) + pathRules(path, freePrefix(program)),
    },
  })
}

export function chooseUserMessage(
  path: PathChoice,
  program: string,
  text: string,
  language: Language,
): string {
  return `The letter:\n\n${text}\n\nThe screens now:\n\n${program}\n\nThe reader chose "${path.label}". Write the new root and the screens of this path. ${writeIn(language)} Answer with OpenUI Lang statements only.`
}

/** System prompt for /api/repair: edit mode, only the changed statements. */
export function repairSystemPrompt(
  language: Language,
  facts: Fact[],
  decision: DecisionState = {},
): string {
  return generateSystemPrompt({
    library: getHeadlessLibrary().toSpec(),
    promptOptions: {
      ...PROMPT_FLAGS,
      editMode: true,
      preamble: `${easyReadPreamble(language, facts)}${decisionRules(decision.exclusive, decision.choice)}

You are repairing screens that broke the Easy Read rules. Answer ONLY the statements that must change, one per line, with the same statement name. Each statement you write replaces the old one. Do not rewrite the whole program. Do not repeat unchanged statements.`,
    },
  })
}

export function repairUserMessage(
  program: string,
  violations: Violation[],
  language: Language,
): string {
  const list = violations
    .map((v) => `- [${v.code}] statement "${v.statementId}": ${v.message}`)
    .join('\n')
  return `Current program:\n\n${program}\n\nFix these violations:\n${list}\n\nWrite only the corrected statements. ${writeIn(language)}`
}

/** System prompt for /api/ask: answer the reader's question as new screens. */
export function askSystemPrompt(
  language: Language,
  facts: Fact[],
  decision: DecisionState = {},
): string {
  const undecided =
    decision.exclusive && decision.choice?.kind !== 'pay'
      ? ' The reader has not chosen to pay: write no @Pay button.'
      : ''
  return generateSystemPrompt({
    library: getHeadlessLibrary().toSpec(),
    promptOptions: {
      ...PROMPT_FLAGS,
      preamble: `${easyReadPreamble(language, facts)}

The reader asked a question about the letter. Answer with NEW screens that answer the question, following all the rules above. Answer only from what the letter says. When the letter does not answer the question, say so on the first screen ("The letter does not say.") and show who to ask, with the sender's phone number from the facts. Never give advice the letter does not give. If the reader says they do not understand a screen, write that screen again, even simpler: shorter sentences, fewer words, the same facts. Name your statements a1, a2, ... and root = Screens([...]). The app appends your screens to the letter.${undecided}`,
    },
  })
}

/** What "I do not understand this" asks for, on the screen the reader is on. */
export function notUnderstandQuestion(title: string): string {
  return `I do not understand the screen "${title}". Write it again, even simpler.`
}

export function askUserMessage(
  question: string,
  program: string,
  language: Language,
  text = '',
): string {
  const letter = text.trim() ? `The letter:\n\n${text.trim()}\n\n` : ''
  return `${letter}The letter's screens so far:\n\n${program}\n\nThe reader asks: "${question}"\n\nAnswer with new screens, from what the letter says. ${writeIn(language)} Answer with the OpenUI Lang program only.`
}
