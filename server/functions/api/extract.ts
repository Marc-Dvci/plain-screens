import { parseISODate } from '../../../shared/dates'
import { filterFactsByText, quoteInText } from '../../../shared/facts'
import { periodEnds } from '../../../shared/periods'
import { EXTRACT_SYSTEM } from '../../../shared/prompts'
import type { ExtractResult, Fact } from '../../../shared/types'
import { reserveCall, type Env } from '../../lib/env'
import {
  admit,
  budgetError,
  errorResponse,
  extractJsonBodySchema,
  extractSchema,
  MAX_IMAGE_BYTES,
  toFactKind,
  toKind,
  toLanguage,
  validateBody,
} from '../../lib/guards'
import { asModelError, chatComplete, type ChatMessage, type ContentPart } from '../../lib/model'

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

/** Pull a JSON object out of a model answer that may be fenced or wrapped in prose. */
function parseJson(content: string): unknown {
  let text = content.trim()
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  if (fence?.[1]) text = fence[1].trim()
  try {
    return JSON.parse(text)
  } catch {
    // fall through to brace extraction
  }
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1))
    } catch {
      return null
    }
  }
  return null
}

/** POST /api/extract: a multipart image or JSON text → the letter's facts, validated and digit-filtered. */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request } = context
  const admitted = admit(context.env, request)
  if ('error' in admitted) return admitted.error
  const { env } = admitted

  const contentType = request.headers.get('Content-Type') ?? ''
  let userContent: string | ContentPart[]
  let original: string | undefined
  let hintLanguage = 'en'
  let isPhoto = false

  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData()
    // workers-types narrows FormData.get to string, but a multipart file entry is a File at runtime.
    const entry: unknown = form.get('image')
    hintLanguage = String(form.get('language') ?? 'en')
    if (!entry || typeof entry !== 'object') return errorResponse(400, 'Expected an image file.')
    const image = entry as File
    isPhoto = true
    if (image.size > MAX_IMAGE_BYTES)
      return errorResponse(413, 'The photo is too big. Choose one under 8 MB.', 'too-big')
    const base64 = toBase64(new Uint8Array(await image.arrayBuffer()))
    const mime = image.type || 'image/jpeg'
    userContent = [
      { type: 'text', text: 'Read this letter and return the JSON object.' },
      { type: 'image_url', image_url: { url: `data:${mime};base64,${base64}` } },
    ]
  } else {
    const parsed = await validateBody(request, extractJsonBodySchema)
    if ('error' in parsed) return parsed.error
    hintLanguage = parsed.data.language
    original = parsed.data.text
    userContent = `Read this letter and return the JSON object:\n\n${parsed.data.text}`
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: EXTRACT_SYSTEM },
    { role: 'user', content: userContent },
  ]

  let extracted: ReturnType<typeof extractSchema.parse> | null = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    // Reading a photo is worth the model's reasoning; pasted text is read as it is.
    if (!(await reserveCall(env))) return budgetError()
    let content: string
    try {
      content = await chatComplete(env, messages, { vision: true, thinking: isPhoto })
    } catch (error) {
      const failure = asModelError(error)
      return errorResponse(502, failure.message, failure.reason)
    }
    const validated = extractSchema.safeParse(parseJson(content))
    if (validated.success) {
      extracted = validated.data
      break
    }
    messages.push(
      { role: 'assistant', content },
      {
        role: 'user',
        content: 'That was not valid JSON. Return only the JSON object, no markdown.',
      },
    )
  }
  if (!extracted)
    return errorResponse(502, 'The letter could not be read. Try again.', 'unreadable')

  const facts: Fact[] = extracted.facts.map((fact) => ({
    kind: toFactKind(fact.kind),
    value: fact.value,
    label: fact.label,
  }))
  const source = original ?? extracted.text
  // A deadline is a date too: kept only when the letter prints it, and always one of the facts a screen may show.
  const deadlines = extracted.deadlines
    .filter((deadline) => parseISODate(deadline.date))
    .map((deadline) => ({ date: deadline.date.trim(), label: deadline.label }))
  for (const { date, label } of deadlines)
    if (!facts.some((fact) => fact.kind === 'date' && fact.value === date))
      facts.push({ kind: 'date', value: date, label })
  const printed = filterFactsByText(facts, source)
  // "Within 28 days of the date of issue": the letter gives a period, and code counts its last day.
  for (const { date, sentence } of periodEnds(source)) {
    const label = `Last day, counted from the letter's words: "${sentence}"`
    if (!printed.some((fact) => fact.kind === 'date' && fact.value === date))
      printed.push({ kind: 'date', value: date, label })
    if (!deadlines.some((deadline) => deadline.date === date)) deadlines.push({ date, label })
  }
  const result: ExtractResult = {
    text: source,
    language: extracted.language ? toLanguage(extracted.language) : toLanguage(hintLanguage),
    sender: extracted.sender,
    kind: toKind(extracted.kind),
    facts: printed,
    deadlines: deadlines.filter(({ date }) =>
      printed.some((fact) => fact.kind === 'date' && fact.value === date),
    ),
    exclusive: quoteInText(extracted.exclusive ?? '', source),
  }
  return Response.json(result)
}
