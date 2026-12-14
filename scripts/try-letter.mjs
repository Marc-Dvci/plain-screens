// Runs letters of your own through the app's pipeline and prints every screen, path and repair.
//   MODEL_API_KEY=... npx tsx scripts/try-letter.mjs letter.txt photo.png letter.txt=fr
// "=fr" asks for the screens in French.
import fs from 'node:fs'
import { decisionPaths, pathProgram } from '../shared/decision.ts'
import { createPipeline, envFromProcess } from './pipeline.mjs'

const pipeline = createPipeline(envFromProcess())
const show = (title, result) => {
  console.log(
    `\n--- ${title}: ${result.first.length} found, ${result.repairs.length} repair rounds, ${result.left.length} left`,
  )
  for (const v of result.first) console.log(`  found [${v.code}] ${v.statementId}: ${v.message}`)
  for (const v of result.left) console.log(`  LEFT  [${v.code}] ${v.statementId}: ${v.message}`)
  console.log(result.program)
}

for (const argument of process.argv.slice(2)) {
  const [file, language = 'en'] = argument.split('=')
  const png = file.endsWith('.png') ? fs.readFileSync(file) : undefined
  const extract = await pipeline.extract(
    png ? { png } : { text: fs.readFileSync(file, 'utf8') },
    language,
  )
  console.log(`\n\n===== ${file} in ${language}: ${extract.kind}, ${extract.facts.length} facts`)
  console.log(
    'exclusive:',
    extract.exclusive ?? '-',
    '| deadlines:',
    JSON.stringify(extract.deadlines),
  )
  const screens = await pipeline.screens(extract, language)
  const first = await pipeline.repair(screens.program, extract, language)
  show('screens', first)
  for (const path of decisionPaths(first.program)) {
    const patch = await pipeline.choose(path, first.program, extract, language)
    const merged = pathProgram(first.program, patch.program)
    show(
      `path "${path.label}" (${path.kind})`,
      await pipeline.repair(merged, extract, language, path, first.program),
    )
  }
}
