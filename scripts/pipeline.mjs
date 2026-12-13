// The pipeline the app runs, called from a script: the same handlers, checks and merges, with the model in between.
import { mergeStatements, createParser } from '@openuidev/lang-core'
import { onRequestPost as askHandler } from '../server/functions/api/ask.ts'
import { onRequestPost as chooseHandler } from '../server/functions/api/choose.ts'
import { onRequestPost as extractHandler } from '../server/functions/api/extract.ts'
import { onRequestPost as repairHandler } from '../server/functions/api/repair.ts'
import { onRequestPost as screensHandler } from '../server/functions/api/screens.ts'
import { checkEasyRead } from '../shared/easyread.ts'
import { decisionPaths } from '../shared/decision.ts'
import { getHeadlessLibrary } from '../shared/library-spec.ts'

export const MAX_REPAIR_ROUNDS = 2

/** The model settings, from the environment only; the key is never written to a file. */
export function envFromProcess() {
  const { MODEL_BASE_URL, MODEL_NAME, MODEL_VISION_NAME, MODEL_API_KEY } = process.env
  if (!MODEL_API_KEY) {
    console.error('MODEL_API_KEY is required in the environment.')
    process.exit(1)
  }
  return { MODEL_BASE_URL, MODEL_NAME, MODEL_VISION_NAME, MODEL_API_KEY }
}

const parser = createParser(getHeadlessLibrary().toJSONSchema(), 'Screens')

export function screenTitles(program) {
  return (parser.parse(program).root?.props.screens ?? [])
    .map((screen) => screen.props?.title)
    .filter((title) => typeof title === 'string')
}

/** Read an SSE response, recording each delta with its arrival time in ms. */
async function collect(response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`)
  const start = Date.now()
  const decoder = new TextDecoder()
  const chunks = []
  let program = ''
  let buffer = ''
  for await (const value of response.body) {
    buffer += decoder.decode(value, { stream: true })
    let split
    while ((split = buffer.indexOf('\n\n')) >= 0) {
      const data = buffer.slice(0, split).replace(/^data:\s*/, '')
      buffer = buffer.slice(split + 2)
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

export function createPipeline(env) {
  // On the loopback address the handlers accept a key without a call budget, as they do for local development.
  const post = (handler, body) =>
    handler({
      env,
      request: new Request('http://localhost/api', {
        method: 'POST',
        body: body instanceof FormData ? body : JSON.stringify(body),
        headers: {
          'CF-Connecting-IP': String(Math.random()),
          ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        },
      }),
    })
  const letterOf = (extract, choice, decision) => ({
    text: extract.text,
    kind: extract.kind,
    deadlines: extract.deadlines,
    exclusive: extract.exclusive,
    choice,
    paths: decision ? decisionPaths(decision) : undefined,
  })
  const check = (program, extract, language, choice, decision) =>
    checkEasyRead(program, extract.facts, language, letterOf(extract, choice, decision))
  const base = (extract, language, choice) => ({
    facts: extract.facts,
    language,
    exclusive: extract.exclusive,
    choice,
  })

  return {
    check,
    async extract(input, language) {
      let body = { text: input.text, language }
      if (input.png) {
        body = new FormData()
        body.append('image', new File([input.png], 'letter.png', { type: 'image/png' }))
        body.append('language', language)
      }
      const response = await post(extractHandler, body)
      if (!response.ok) throw new Error(`extract failed: ${await response.text()}`)
      return response.json()
    },
    async screens(extract, language) {
      return collect(await post(screensHandler, { text: extract.text, ...base(extract, language) }))
    },
    async choose(path, program, extract, language) {
      return collect(
        await post(chooseHandler, {
          path,
          program,
          text: extract.text,
          facts: extract.facts,
          language,
        }),
      )
    },
    async ask(question, program, extract, language, choice) {
      return collect(
        await post(askHandler, {
          question,
          program,
          text: extract.text,
          ...base(extract, language, choice),
        }),
      )
    },
    /** Check, send the broken statements back, merge; at most two rounds. */
    async repair(program, extract, language, choice, decision) {
      const repairs = []
      let current = check(program, extract, language, choice, decision)
      const first = current
      while (current.length > 0 && repairs.length < MAX_REPAIR_ROUNDS) {
        const patch = await collect(
          await post(repairHandler, {
            program,
            violations: current,
            ...base(extract, language, choice),
          }),
        )
        repairs.push({ violations: current, chunks: patch.chunks })
        program = mergeStatements(program, patch.program, 'root')
        current = check(program, extract, language, choice, decision)
      }
      return { program, first, repairs, left: current }
    },
  }
}
