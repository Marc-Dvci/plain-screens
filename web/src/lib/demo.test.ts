import { describe, expect, it, vi } from 'vitest'
import { LANGUAGES, LETTER_KINDS, type PathChoice, type Recording } from '@shared/types'
import { createDemoTransport, DemoQuestionError, kindQuestions, suggestedQuestions } from './demo'
import type { Transport } from './transport'

const recording: Recording = {
  name: 'test',
  extract: {
    text: 'letter',
    language: 'en',
    sender: 'Sender',
    kind: 'bill',
    facts: [],
    deadlines: [],
  },
  screens: [
    { t: 0, delta: 'root = ' },
    { t: 1, delta: 'Screens([])' },
  ],
  violations: [],
  repairs: [{ violations: [], chunks: [{ t: 0, delta: 'l1 = Line("Fixed.")' }] }],
  asks: [
    {
      question: 'What happens if I pay late?',
      kind: 'question',
      chunks: [{ t: 0, delta: 'late' }],
    },
    {
      question: 'I do not understand the screen "Pay". Write it again, even simpler.',
      kind: 'simpler',
      chunks: [{ t: 0, delta: 'simpler' }],
    },
  ],
  paths: [
    {
      path: { label: 'Appeal', kind: 'appeal' },
      chunks: [{ t: 0, delta: 'appeal' }],
      repairs: [{ violations: [], chunks: [{ t: 0, delta: 'appeal repaired' }] }],
    },
  ],
  finalProgram: '',
}

const request = { program: '', facts: [], language: 'en' as const }

async function collect(run: (onDelta: (d: string) => void) => Promise<void>): Promise<string> {
  let text = ''
  await run((delta) => {
    text += delta
  })
  return text
}

function fakeLive(): Transport {
  return {
    extract: vi.fn(async () => recording.extract),
    screens: vi.fn(async () => undefined),
    repair: vi.fn(async (_r, onDelta) => onDelta('live repair')),
    ask: vi.fn(async (_r, onDelta) => onDelta('live answer')),
    choose: vi.fn(async (_r, onDelta) => onDelta('live path')),
  }
}

describe('demo transport', () => {
  it('replays the screens as deltas', async () => {
    const transport = createDemoTransport(recording)
    const text = await collect((d) => transport.screens({ text: '', ...request }, d))
    expect(text).toBe('root = Screens([])')
  })

  it('replays the answer to a recorded question, whatever its spacing and case', async () => {
    const transport = createDemoTransport(recording)
    const text = await collect((d) =>
      transport.ask({ question: '  what happens if I PAY late? ', ...request }, d),
    )
    expect(text).toBe('late')
  })

  it('refuses a question it has no answer for, instead of replaying another answer', async () => {
    const transport = createDemoTransport(recording)
    await expect(
      transport.ask({ question: 'Can I pay in parts?', ...request }, () => undefined),
    ).rejects.toBeInstanceOf(DemoQuestionError)
  })

  it('sends an unrecorded question to the live model when there is one', async () => {
    const live = fakeLive()
    const transport = createDemoTransport(recording, { live })
    const text = await collect((d) =>
      transport.ask({ question: 'Can I pay in parts?', ...request }, d),
    )
    expect(text).toBe('live answer')
    expect(live.ask).toHaveBeenCalledOnce()
  })

  it('replays the recorded repair once, then repairs live or not at all', async () => {
    const live = fakeLive()
    const transport = createDemoTransport(recording, { live })
    const repair = { program: '', violations: [], facts: [], language: 'en' as const }
    expect(await collect((d) => transport.repair(repair, d))).toBe('l1 = Line("Fixed.")')
    expect(await collect((d) => transport.repair(repair, d))).toBe('live repair')
    const offline = createDemoTransport(recording)
    await collect((d) => offline.repair(repair, d))
    expect(await collect((d) => offline.repair(repair, d))).toBe('')
  })

  it('a reopened letter never replays the screens repair again', async () => {
    const transport = createDemoTransport(recording, { screensDone: true })
    const repair = { program: '', violations: [], facts: [], language: 'en' as const }
    expect(await collect((d) => transport.repair(repair, d))).toBe('')
  })

  it('replays a path with its own repair, and refuses one it does not hold', async () => {
    const transport = createDemoTransport(recording, { screensDone: true })
    const repair = { program: '', violations: [], facts: [], language: 'en' as const }
    const path = { label: 'Appeal', kind: 'appeal' } as const
    const choose = (p: PathChoice) =>
      collect((d) => transport.choose({ path: p, text: '', ...request }, d))
    expect(await choose(path)).toBe('appeal')
    expect(await collect((d) => transport.repair(repair, d))).toBe('appeal repaired')
    expect(await collect((d) => transport.repair(repair, d))).toBe('')
    await expect(choose({ label: 'Pay', kind: 'pay' })).rejects.toBeInstanceOf(DemoQuestionError)
  })

  it('shows the recorded questions as taps, not the requests for a simpler screen', () => {
    expect(suggestedQuestions(recording)).toEqual(['What happens if I pay late?'])
  })
})

describe('kindQuestions', () => {
  it("gives a letter of the reader's own two questions to tap, for every kind and language", () => {
    for (const kind of LETTER_KINDS) {
      for (const language of LANGUAGES) {
        const questions = kindQuestions(kind, language)
        expect(questions, `${kind} ${language}`).toHaveLength(2)
        for (const q of questions) expect(q.length).toBeGreaterThan(5)
      }
    }
    expect(kindQuestions('bill', 'en')).toEqual([
      'What happens if I pay late?',
      'Can I pay in smaller amounts?',
    ])
  })
})
