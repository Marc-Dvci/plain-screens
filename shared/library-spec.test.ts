import { createParser } from '@openuidev/lang-core'
import { describe, expect, it } from 'vitest'
import { getHeadlessLibrary } from './library-spec'
import { EXAMPLE_PROGRAMS, screensSystemPrompt } from './prompts'

describe('the Easy Read library', () => {
  it('has every component and action in its JSON schema', () => {
    const schema = getHeadlessLibrary().toJSONSchema()
    for (const name of [
      'Screens',
      'Screen',
      'Picture',
      'Line',
      'Fact',
      'Choice',
      'Decision',
      'Path',
      'Checklist',
      'BigButton',
    ]) {
      expect(schema.$defs?.[name]).toBeDefined()
    }
    for (const name of ['Call', 'Pay', 'Remind', 'AskHelper', 'Done']) {
      expect(schema.actions?.[name]).toBeDefined()
    }
  })

  it('parses every example without errors', () => {
    const parser = createParser(getHeadlessLibrary().toJSONSchema(), 'Screens')
    for (const program of Object.values(EXAMPLE_PROGRAMS)) {
      const result = parser.parse(program)
      expect(result.meta.errors).toEqual([])
      expect(result.root?.typeName).toBe('Screens')
      expect(result.meta.incomplete).toBe(false)
    }
  })

  it('generates a system prompt that teaches the rulebook', () => {
    const prompt = screensSystemPrompt('en', [{ kind: 'amount', value: '84 euros', label: 'pay' }])
    expect(prompt).toContain('Screens(screens: Screen[])')
    expect(prompt).toContain('at most 15 words')
    expect(prompt).toContain('@Pay(amount: string')
    expect(prompt).toContain('@ToAssistant')
    expect(prompt).toContain('84 euros')
    expect(prompt).toContain('Example 1')
  })
})
