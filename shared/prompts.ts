import { generateSystemPrompt } from '@openuidev/lang-core'
import { getHeadlessLibrary } from './library-spec'
import type { Fact, Language, Violation } from './types'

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

export const EXTRACT_SYSTEM = `You read letters for people who find reading hard. Return ONLY a JSON object, no markdown fence, with these keys:
- "text": the full words of the letter, copied exactly, numbers as printed.
- "language": the language of the letter, one of "en", "fr", "es", "de", "ar", "uk", "pl", "pt".
- "sender": the organisation or person who sent the letter.
- "kind": one of "bill", "appointment", "school", "fine", "other".
- "facts": an array of { "kind", "value", "label" }. kind is "amount", "date", "time", "place", "phone", "person" or "reference". Copy every value exactly from the letter: amounts as digits with the currency word ("84 euros"), dates as YYYY-MM-DD, times as HH:MM, phone numbers, IBAN and references as printed. label is a short plain phrase like "You must pay" or "Pay by this day". Include EVERY number the reader must act on: every amount (full and discounted), every date (appointment, due date, discount deadline, return-by date), every time, phone number, reference, IBAN, room number, every postal address the reader must send something to (as a "place" fact, copied in full with its postal code), every duration the reader needs, even written in words (as a "reference" fact copied as printed, like "about thirty minutes"), and every day-count period like "14 days" or "28 days" (as a "reference" fact). If the letter says "pay within 14 days for a discount", include both the "14 days" reference fact and the discount deadline as a date fact.
- "deadlines": an array of { "date": "YYYY-MM-DD", "label" } for EVERY date something must be done by, including due dates, discount deadlines and return-by dates.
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
b1 = BigButton("Pay now", @Pay("47 euros", "5566778899", "IE12 BOFI 9000 0112 3456 78", "https://pay.eastgate-water.example", "2026-03-02"), Picture("pay"), "primary")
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
    { kind: 'reference', value: 'IE12 BOFI 9000 0112 3456 78', label: 'Bank account' },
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
- A @Remind or @Pay date is a deadline or appointment from the facts, never the date of the letter. When the letter gives a period without its end date ("within 28 days"), write the period in a Line and add no reminder for it.
- Dates as YYYY-MM-DD in Fact values, @Remind and @Pay. The app writes the date for the reader and adds relative hints like "in 12 days": never write weekday names or day counts yourself.
- Never write "today", "tomorrow" or "yesterday": the reader may open the screens on any day. Show the date as a Fact instead. A period the letter gives keeps its starting point: "within 28 days of the date on the letter", never "28 days from today".
- Keep every condition the letter puts on an instruction. If the letter says "Do not pay if you intend to appeal", write "If you want to appeal, do not pay." Never turn a conditional instruction into an order, and never leave out what happens when the reader does nothing.
- Amounts as digits with the currency word, like "84 euros".
- No abbreviations (write "Doctor", not "Dr."), no ALL-CAPS words, no jargon.
- A Choice has at most 3 short options. A screen has at most 2 BigButtons.
- Name every statement (root, s1, s2, l1, f1, b1, ...). root = Screens([...]) lists the screens in reading order. Prefer named statements over inline components.
- Wire the buttons with the library actions: @Call, @Pay, @Remind, @AskHelper, @Done. @Pay takes amount, reference, iban, url, due in that order; copy them from the letter and use "" for a value the letter does not give.`
}

const PROMPT_FLAGS = { toolCalls: false, bindings: false, builtinFunctions: false } as const

/** System prompt for /api/screens: the library rulebook plus the reader and the facts. */
export function screensSystemPrompt(language: Language, facts: Fact[]): string {
  return generateSystemPrompt({
    library: getHeadlessLibrary().toSpec(),
    promptOptions: {
      ...PROMPT_FLAGS,
      preamble: easyReadPreamble(language, facts),
      examples: [
        `Example 1 — an energy bill:\n\n${EXAMPLE_PROGRAMS.energy}`,
        `Example 2 — a doctor's appointment:\n\n${EXAMPLE_PROGRAMS.appointment}`,
        `Example 3 — a school form:\n\n${EXAMPLE_PROGRAMS.school}`,
      ],
    },
  })
}

export function screensUserMessage(text: string, language: Language): string {
  return `Here is the letter:\n\n${text}\n\nWrite the screens in ${LANGUAGE_ENGLISH[language]}. Answer with the OpenUI Lang program only.`
}

/** System prompt for /api/repair: edit mode, only the changed statements. */
export function repairSystemPrompt(language: Language, facts: Fact[]): string {
  return generateSystemPrompt({
    library: getHeadlessLibrary().toSpec(),
    promptOptions: {
      ...PROMPT_FLAGS,
      editMode: true,
      preamble: `${easyReadPreamble(language, facts)}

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
  return `Current program:\n\n${program}\n\nFix these violations:\n${list}\n\nWrite only the corrected statements, in ${LANGUAGE_ENGLISH[language]}.`
}

/** System prompt for /api/ask: answer the reader's question as new screens. */
export function askSystemPrompt(language: Language, facts: Fact[]): string {
  return generateSystemPrompt({
    library: getHeadlessLibrary().toSpec(),
    promptOptions: {
      ...PROMPT_FLAGS,
      preamble: `${easyReadPreamble(language, facts)}

The reader asked a question about the letter. Answer with NEW screens that answer the question, following all the rules above. Answer only from what the letter says. When the letter does not answer the question, say so on the first screen ("The letter does not say.") and show who to ask, with the sender's phone number from the facts. Never give advice the letter does not give. If the reader says they do not understand a screen, write that screen again, even simpler: shorter sentences, fewer words, the same facts. Name your statements a1, a2, ... and root = Screens([...]). The app appends your screens to the letter.`,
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
  return `${letter}The letter's screens so far:\n\n${program}\n\nThe reader asks: "${question}"\n\nAnswer in ${LANGUAGE_ENGLISH[language]} with new screens, from what the letter says. Answer with the OpenUI Lang program only.`
}
