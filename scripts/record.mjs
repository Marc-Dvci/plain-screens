// Runs the real pipeline (extract → screens → check → repair → ask) for each example
// against the configured model and saves web/public/recordings/<name>.json.
// The key is passed through environment variables only; it is never written to a file.
//   MODEL_BASE_URL / MODEL_NAME / MODEL_VISION_NAME / MODEL_API_KEY
// Run: npm run record   (tsx scripts/record.mjs)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createParser, mergeStatements } from '@openuidev/lang-core'
import { checkEasyRead } from '../shared/easyread.ts'
import { getHeadlessLibrary } from '../shared/library-spec.ts'
import { notUnderstandQuestion } from '../shared/prompts.ts'
import { onRequestPost as extractHandler } from '../server/functions/api/extract.ts'
import { onRequestPost as screensHandler } from '../server/functions/api/screens.ts'
import { onRequestPost as repairHandler } from '../server/functions/api/repair.ts'
import { onRequestPost as askHandler } from '../server/functions/api/ask.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const examplesDir = path.join(here, '..', 'web', 'public', 'examples')
const recordingsDir = path.join(here, '..', 'web', 'public', 'recordings')

const env = {
  MODEL_BASE_URL: process.env.MODEL_BASE_URL,
  MODEL_NAME: process.env.MODEL_NAME,
  MODEL_VISION_NAME: process.env.MODEL_VISION_NAME,
  MODEL_API_KEY: process.env.MODEL_API_KEY,
}
if (!env.MODEL_API_KEY) {
  console.error('MODEL_API_KEY is required in the environment to record.')
  process.exit(1)
}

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
const ASK_TRIES = 3

const parser = createParser(getHeadlessLibrary().toJSONSchema(), 'Screens')
function screenTitles(program) {
  const screens = parser.parse(program).root?.props.screens ?? []
  return screens.map((screen) => screen.props?.title).filter((title) => typeof title === 'string')
}

function post(url, body, headers) {
  return new Request(url, { method: 'POST', body, headers })
}

/** Read an SSE response, recording each delta with its arrival time in ms. */
async function collectSSE(response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`)
  const start = Date.now()
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const chunks = []
  let program = ''
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let split
    while ((split = buffer.indexOf('\n\n')) >= 0) {
      const raw = buffer.slice(0, split)
      buffer = buffer.slice(split + 2)
      const data = raw
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .join('\n')
      if (!data) continue
      const event = JSON.parse(data)
      if (event.error) throw new Error(event.error)
      if (event.delta) {
        chunks.push({ t: Date.now() - start, delta: event.delta })
        program += event.delta
      }
    }
  }
  return { chunks, program }
}

fs.mkdirSync(recordingsDir, { recursive: true })

for (const example of EXAMPLES.filter((e) => ONLY.length === 0 || ONLY.includes(e.name))) {
  const { name, questions } = example
  console.log(`\n=== ${name} ===`)
  const png = fs.readFileSync(path.join(examplesDir, `${name}.png`))
  const form = new FormData()
  form.append('image', new File([png], `${name}.png`, { type: 'image/png' }))
  form.append('language', 'en')
  const extractResponse = await extractHandler({
    request: post('http://local/api/extract', form),
    env,
  })
  if (!extractResponse.ok) throw new Error(`extract failed: ${await extractResponse.text()}`)
  const extract = await extractResponse.json()
  console.log(
    `extract: sender=${extract.sender} kind=${extract.kind} facts=${extract.facts.length}`,
  )

  const language = 'en'
  const screensResponse = await screensHandler({
    request: post(
      'http://local/api/screens',
      JSON.stringify({ text: extract.text, facts: extract.facts, language }),
      { 'Content-Type': 'application/json' },
    ),
    env,
  })
  const screens = await collectSSE(screensResponse)
  console.log(`screens: ${screens.chunks.length} chunks`)

  let program = screens.program
  const violations = checkEasyRead(program, extract.facts, language)
  console.log(`initial violations: ${violations.length}`)

  const repairs = []
  let current = violations
  let rounds = 0
  while (current.length > 0 && rounds < 2) {
    const repairResponse = await repairHandler({
      request: post(
        'http://local/api/repair',
        JSON.stringify({ program, violations: current, facts: extract.facts, language }),
        { 'Content-Type': 'application/json' },
      ),
      env,
    })
    const repair = await collectSSE(repairResponse)
    repairs.push({ violations: current, chunks: repair.chunks })
    program = mergeStatements(program, repair.program, 'root')
    current = checkEasyRead(program, extract.facts, language)
    console.log(
      `repair round ${rounds + 1}: ${repair.chunks.length} chunks, ${current.length} left`,
    )
    rounds += 1
  }
  if (current.length > 0) {
    for (const v of current) console.log(`  [${v.code}] ${v.statementId}: ${v.message}`)
    throw new Error(`${name}: ${current.length} violations left after repair; run it again`)
  }
  console.log(program)

  // Answers are replayed in demo mode without a repair, so each one must pass the checker as written.
  const asks = []
  const requests = [
    ...questions.map((question) => ({ question, kind: 'question' })),
    ...screenTitles(program).map((title) => ({
      question: notUnderstandQuestion(title),
      kind: 'simpler',
    })),
  ]
  for (const { question, kind } of requests) {
    let kept = null
    for (let attempt = 1; attempt <= ASK_TRIES && !kept; attempt += 1) {
      const askResponse = await askHandler({
        request: post(
          'http://local/api/ask',
          JSON.stringify({ question, program, text: extract.text, facts: extract.facts, language }),
          { 'Content-Type': 'application/json' },
        ),
        env,
      })
      const ask = await collectSSE(askResponse)
      const left = checkEasyRead(ask.program, extract.facts, language)
      const parsed = screenTitles(ask.program).length
      console.log(
        `ask "${question.slice(0, 50)}" try ${attempt}: ${ask.chunks.length} chunks, ${parsed} screens, ${left.length} violations`,
      )
      if (left.length === 0 && parsed > 0) kept = { question, kind, chunks: ask.chunks }
      else for (const v of left) console.log(`  [${v.code}] ${v.statementId}: ${v.message}`)
    }
    if (!kept) throw new Error(`no clean answer to "${question}" after ${ASK_TRIES} tries`)
    asks.push(kept)
  }

  const recording = {
    name,
    extract,
    screens: screens.chunks,
    violations,
    repairs,
    asks,
    finalProgram: program,
  }
  fs.writeFileSync(path.join(recordingsDir, `${name}.json`), JSON.stringify(recording, null, 1))
  console.log(`saved ${name}.json`)
}
console.log('\nAll recordings saved.')
