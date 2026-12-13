import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkEasyRead } from '@shared/easyread'
import { linkInLetter } from '@shared/facts'
import type { Recording } from '@shared/types'
import { decisionPaths, pathProgram } from '@shared/decision'
import { mergeRepair } from './pipeline'

const dir = path.resolve(__dirname, '../../public/recordings')
const recordings: Recording[] = fs
  .readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as Recording)
const joined = (chunks: { delta: string }[]): string => chunks.map((c) => c.delta).join('')

describe('the recorded runs replayed in demo mode', () => {
  it('cover the four example letters', () => {
    expect(recordings.map((r) => r.name).sort()).toEqual([
      'brookside',
      'hillcrest',
      'northfield',
      'riverside',
    ])
  })

  it.each(recordings.map((r) => [r.name, r] as const))(
    '%s: every web link the recorded screens offer is printed in the letter',
    (_name, recording) => {
      const links = recording.finalProgram.match(/https?:\/\/[^"\s]+/g) ?? []
      for (const link of links) expect(linkInLetter(link, recording.extract.text), link).toBe(true)
    },
  )

  it.each(recordings.map((r) => [r.name, r] as const))(
    '%s: the screens and their repairs merge into screens that pass every rule',
    (_name, recording) => {
      const { facts, language } = recording.extract
      let program = joined(recording.screens)
      expect(checkEasyRead(program, facts, language, recording.extract)).toEqual(
        recording.violations,
      )
      for (const repair of recording.repairs) program = mergeRepair(program, joined(repair.chunks))
      expect(checkEasyRead(program, facts, language, recording.extract)).toEqual([])
    },
  )

  it('the parking letter holds the screens of every path its Decision offers', () => {
    const { extract, finalProgram, paths } = recordings.find((r) => r.name === 'brookside')!
    const offered = decisionPaths(finalProgram)
    expect(offered.map((path) => path.kind)).toEqual(['pay', 'appeal', 'compare'])
    expect(paths!.map(({ path }) => path)).toEqual(offered)
    for (const { path, chunks, repairs } of paths!) {
      const letter = { ...extract, choice: path, paths: offered }
      let program = pathProgram(finalProgram, joined(chunks))
      for (const repair of repairs) program = mergeRepair(program, joined(repair.chunks))
      expect(checkEasyRead(program, extract.facts, 'en', letter), path.label).toEqual([])
      expect(program.includes('@Pay('), path.label).toBe(path.kind === 'pay')
    }
  })

  it.each(recordings.map((r) => [r.name, r] as const))(
    '%s: every recorded answer passes every rule as written, so replay needs no repair',
    (_name, recording) => {
      const { facts, language } = recording.extract
      for (const ask of recording.asks) {
        const choice = recording.paths?.find(({ path }) => path.label === ask.path)?.path
        const left = checkEasyRead(joined(ask.chunks), facts, language, {
          ...recording.extract,
          choice,
        })
        // An answer is screens about the letter: the Decision itself stays on the screens it answers.
        expect(
          left.filter((v) => v.code !== 'decide-first'),
          ask.question,
        ).toEqual([])
      }
      expect(recording.asks.filter((ask) => ask.kind === 'question')).toHaveLength(2)
    },
  )
})
