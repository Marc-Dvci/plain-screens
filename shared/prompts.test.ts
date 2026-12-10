import { describe, expect, it } from 'vitest'
import {
  askSystemPrompt,
  askUserMessage,
  notUnderstandQuestion,
  screensSystemPrompt,
} from './prompts'

describe('prompts', () => {
  it('a question carries the letter, so the answer comes from the letter and not the screens alone', () => {
    const message = askUserMessage(
      'How do I appeal?',
      'root = Screens([s1])',
      'en',
      'Appeal in writing to PO Box 4471.',
    )
    expect(message.indexOf('Appeal in writing to PO Box 4471.')).toBeLessThan(
      message.indexOf('root = Screens([s1])'),
    )
    expect(message).toContain('"How do I appeal?"')
  })

  it('a question without the letter still sends the screens', () => {
    expect(askUserMessage('Why?', 'root = Screens([s1])', 'fr')).not.toContain('The letter:')
  })

  it('tells the model to say when the letter does not answer, instead of guessing', () => {
    expect(askSystemPrompt('en', [])).toContain('The letter does not say.')
  })

  it('keeps the conditions of an instruction and leaves the day count to the app', () => {
    const prompt = screensSystemPrompt('en', [])
    expect(prompt).toContain('Keep every condition the letter puts on an instruction')
    expect(prompt).toContain('Never write "today", "tomorrow" or "yesterday"')
  })

  it('asks for a simpler version of the screen the reader is on', () => {
    expect(notUnderstandQuestion('Pay the fine')).toBe(
      'I do not understand the screen "Pay the fine". Write it again, even simpler.',
    )
  })
})
