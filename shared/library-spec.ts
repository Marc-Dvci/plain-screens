import { action, createLibrary, defineAction, defineComponent } from '@openuidev/lang-core'
import { z } from 'zod'
import { FACT_KINDS, PATH_KINDS } from './types'

/**
 * The Easy Read component library: the only components the model can answer with.
 *
 * This module is the single source of truth for the library: the server builds
 * its system prompt from it, the checker parses programs against it, and
 * web/src/library gives the same schemas their React renderers. The schemas make
 * a `Picture` part of every `Screen`; the descriptions state the other rules (a
 * `Line` is one sentence, a `Choice` has at most three options), and
 * shared/easyread.ts checks them in code.
 *
 * The renderers here are stubs: lang-core never calls them, it only reads the
 * schemas, names and descriptions to build prompts and JSON Schema.
 */

const stub = () => null

export const Picture = defineComponent({
  name: 'Picture',
  description:
    'A pictogram found by one simple English keyword, like "pay", "doctor", "calendar", "phone", "school".',
  props: z.object({
    keyword: z.string(),
    label: z.string().optional(),
  }),
  component: stub,
})

export const Line = defineComponent({
  name: 'Line',
  description: 'One short sentence of at most 15 words.',
  props: z.object({
    text: z.string(),
    picture: z.optional(Picture.ref),
  }),
  component: stub,
})

export const Fact = defineComponent({
  name: 'Fact',
  description:
    'A key fact shown very large. Amounts as digits with the currency word ("84 euros"); dates as YYYY-MM-DD (the app writes them for the reader).',
  props: z.object({
    kind: z.enum(FACT_KINDS),
    value: z.string(),
    label: z.string(),
  }),
  component: stub,
})

export const Choice = defineComponent({
  name: 'Choice',
  description:
    'A question for the reader with at most 3 short options; the answer is sent with @ToAssistant.',
  props: z.object({
    question: z.string(),
    options: z.array(z.string()),
  }),
  component: stub,
})

export const Path = defineComponent({
  name: 'Path',
  description:
    'One path of a Decision, in at most 5 words. kind: "pay" (the reader pays the sender), "appeal" (disagree, dispute, refuse), "other" (accept, sign, anything else), or "compare" (help to choose).',
  props: z.object({
    label: z.string(),
    kind: z.enum(PATH_KINDS),
  }),
  component: stub,
})

export const Decision = defineComponent({
  name: 'Decision',
  description:
    'The choice a letter puts to the reader when one path closes another, like pay or appeal. At most 3 paths. When the reader picks one, the app asks for the screens of that path.',
  props: z.object({
    question: z.string(),
    paths: z.array(Path.ref),
  }),
  component: stub,
})

export const Checklist = defineComponent({
  name: 'Checklist',
  description: 'Things to bring or do. The reader ticks them (state kept in the letter).',
  props: z.object({
    name: z.string(),
    items: z.array(z.string()),
  }),
  component: stub,
})

export const BigButton = defineComponent({
  name: 'BigButton',
  description: 'A large button. At most 2 per screen.',
  props: z.object({
    label: z.string(),
    action: action(),
    picture: z.optional(Picture.ref),
    variant: z.enum(['primary', 'secondary']).optional(),
  }),
  component: stub,
})

export const Screen = defineComponent({
  name: 'Screen',
  description: 'One idea. Title of at most 6 words. At most 5 lines.',
  props: z.object({
    picture: Picture.ref,
    title: z.string(),
    lines: z.array(z.union([Line.ref, Fact.ref, Choice.ref, Decision.ref, Checklist.ref])),
    actions: z.array(BigButton.ref).optional(),
    tone: z.enum(['info', 'todo', 'warning', 'good']).optional(),
  }),
  component: stub,
})

export const Screens = defineComponent({
  name: 'Screens',
  description:
    'All screens of the answer, in reading order. First the main message, last "What to do".',
  props: z.object({
    screens: z.array(Screen.ref),
  }),
  component: stub,
})

export const Call = defineAction({
  name: 'Call',
  description: "Call a phone number from the letter. Opens the reader's phone app.",
  params: z.object({ phone: z.string(), who: z.string() }),
})

export const Pay = defineAction({
  name: 'Pay',
  description: 'Open the pay helper: amount, bank details, due date. The app never moves money.',
  params: z.object({
    amount: z.string(),
    reference: z.string().optional(),
    iban: z.string().optional(),
    url: z.string().optional(),
    due: z.string().optional(),
  }),
})

export const Remind = defineAction({
  name: 'Remind',
  description: "Save a date to the reader's calendar as a reminder. Date as YYYY-MM-DD.",
  params: z.object({ date: z.string(), title: z.string() }),
})

export const AskHelper = defineAction({
  name: 'AskHelper',
  description: 'Show a short summary the reader can share with someone they trust.',
  params: z.object({ summary: z.string() }),
})

export const Done = defineAction({
  name: 'Done',
  description: 'Mark the letter as done.',
  params: z.object({}),
})

export const libraryActions = [Call, Pay, Remind, AskHelper, Done]

/**
 * The library used for prompts, parsing and checking, with no React.
 * Created lazily: createLibrary mints a random instance id, which the Workers
 * runtime forbids in module global scope, so it must run inside a handler.
 */
let headless: ReturnType<typeof createLibrary> | null = null

export function getHeadlessLibrary(): ReturnType<typeof createLibrary> {
  headless ??= createLibrary({
    components: [
      Screens,
      Screen,
      Picture,
      Line,
      Fact,
      Choice,
      Decision,
      Path,
      Checklist,
      BigButton,
    ],
    actions: libraryActions,
    root: 'Screens',
    id: 'easy-read',
  })
  return headless
}
