// Runs the real pipeline (extract → screens → check → repair → paths → questions) for each example
// against the configured model and saves web/public/recordings/<name>.json.
// The key is passed through environment variables only; it is never written to a file.
//   MODEL_BASE_URL / MODEL_NAME / MODEL_VISION_NAME / MODEL_API_KEY
// Run: npm run record   (tsx scripts/record.mjs [example ...])
// The recordings in the repository: qwen3.8-flash, brookside on 13 December 2026, the other three on 10 December.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { decisionPaths, pathProgram } from '../shared/decision.ts'
import { notUnderstandQuestion } from '../shared/prompts.ts'
import { createPipeline, envFromProcess, screenTitles } from './pipeline.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const examplesDir = path.join(here, '..', 'web', 'public', 'examples')
const recordingsDir = path.join(here, '..', 'web', 'public', 'recordings')
const pipeline = createPipeline(envFromProcess())

// The questions shown as taps in demo mode. "I do not understand this" is recorded for every screen.
const EXAMPLES = [
  {
    name: 'northfield',
    questions: ['What happens if I pay late?', 'Can I pay in smaller amounts?'],
  },
  { name: 'riverside', questions: ['What if I cannot come?', 'How long will it take?'] },
  {
    name: 'hillcrest',
    questions: ['What if the cost is a problem?', 'What should my child wear?'],
  },
  { name: 'brookside', questions: ['How do I appeal?', 'What if I do not pay?'] },
]
const ONLY = process.argv.slice(2)
const TRIES = 6
const language = 'en'

fs.mkdirSync(recordingsDir, { recursive: true })

/** Demo mode replays the answers to questions without a repair, so each one must pass the checker as the model wrote it. */
async function clean(title, run, check) {
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    const answer = await run()
    const screens = screenTitles(answer.program).length
    const left = screens > 0 ? check(answer.program) : [{ code: 'empty', message: 'no screen' }]
    console.log(`${title.slice(0, 70)} · try ${attempt}: ${screens} screens, ${left.length} found`)
    if (left.length === 0) return answer
    for (const v of left) console.log(`  [${v.code}] ${v.statementId ?? ''}: ${v.message}`)
  }
  throw new Error(`no clean answer to "${title}" after ${TRIES} tries`)
}

for (const { name, questions } of EXAMPLES.filter((e) => !ONLY.length || ONLY.includes(e.name))) {
  console.log(`\n=== ${name} ===`)
  const png = fs.readFileSync(path.join(examplesDir, `${name}.png`))
  const extract = await pipeline.extract({ png }, language)
  console.log(
    `${extract.sender}, ${extract.kind}, ${extract.facts.length} facts; ${extract.exclusive ?? ''}`,
  )

  const screens = await pipeline.screens(extract, language)
  const { program, first, repairs, left } = await pipeline.repair(
    screens.program,
    extract,
    language,
  )
  if (left.length > 0) {
    for (const v of left) console.log(`  [${v.code}] ${v.statementId}: ${v.message}`)
    throw new Error(`${name}: ${left.length} problems left after the repairs; run it again`)
  }
  console.log(`screens: ${first.length} found, ${repairs.length} repairs\n${program}`)

  // Every path the Decision offers, then what a reader may ask on any screen of the letter or of a path.
  const paths = []
  const branches = [{ program, choice: undefined }]
  for (const choice of decisionPaths(program)) {
    const edit = await pipeline.choose(choice, program, extract, language)
    const written = pathProgram(program, edit.program)
    const result = await pipeline.repair(written, extract, language, choice, program)
    console.log(
      `path "${choice.label}": ${result.first.length} found, ${result.repairs.length} repairs\n${result.program}`,
    )
    if (written === program || result.left.length > 0) {
      for (const v of result.left) console.log(`  [${v.code}] ${v.statementId}: ${v.message}`)
      throw new Error(`${name}, ${choice.label}: no finished screens; run it again`)
    }
    paths.push({ path: choice, chunks: edit.chunks, repairs: result.repairs })
    branches.push({ program: result.program, choice })
  }
  const asks = []
  for (const { program: shown, choice } of branches) {
    const titles = screenTitles(shown).map(notUnderstandQuestion)
    for (const question of choice ? titles : [...questions, ...titles]) {
      const { chunks } = await clean(
        question,
        () => pipeline.ask(question, shown, extract, language, choice),
        // An answer is checked as screens of the letter: it holds no Decision of its own.
        (text) =>
          pipeline.check(text, extract, language, choice).filter((v) => v.code !== 'decide-first'),
      )
      asks.push({
        question,
        kind: titles.includes(question) ? 'simpler' : 'question',
        ...(choice ? { path: choice.label } : {}),
        chunks,
      })
    }
  }
  const recording = {
    name,
    extract,
    screens: screens.chunks,
    violations: first,
    repairs,
    asks,
    ...(paths.length ? { paths } : {}),
    finalProgram: program,
  }
  fs.writeFileSync(path.join(recordingsDir, `${name}.json`), JSON.stringify(recording, null, 1))
  console.log(`saved ${name}.json`)
}
console.log('\nAll recordings saved.')
