// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequestPost as ask } from './functions/api/ask'
import { onRequestPost as choose } from './functions/api/choose'
import { onRequestGet as config } from './functions/api/config'
import { onRequestPost as extract } from './functions/api/extract'
import { onRequestPost as key } from './functions/api/key'
import { onRequestPost as repair } from './functions/api/repair'
import { onRequestPost as screens } from './functions/api/screens'
import type { Env } from './lib/env'
import { MAX_IMAGE_BYTES, MAX_TEXT_CHARS } from './lib/guards'

// The handlers are called through their real entry point, with a Request and an Env, as Pages calls them.
type Handler = (context: never) => Response | Promise<Response>
let ipCount = 0
/** Each test speaks from its own address, so the rate limit of one test never touches another. */
const freshIp = (): string => `203.0.113.${(ipCount += 1)}`

function call(handler: unknown, request: Request, env: Env): Promise<Response> {
  return Promise.resolve((handler as Handler)({ request, env } as never))
}

function post(path: string, body: unknown, ip = freshIp()): Request {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const LIVE: Env = { MODEL_API_KEY: 'test-key', MODEL_BASE_URL: 'https://gateway.test/v1' }
const ASK = {
  question: 'How do I appeal?',
  program: 'root = Screens([s1])',
  facts: [],
  language: 'en',
}

const SCREENS = { text: 'A letter', facts: [], language: 'en' }

const CHOOSE = {
  path: { label: 'Appeal the fine', kind: 'appeal' },
  program: 'root = Screens([s1])',
  text: 'Paying closes the case. Appeal to PO Box 4471.',
  facts: [],
  language: 'fr',
}

/** A fake model that streams two deltas, and the requests the server sent it. */
function fakeModel(): { sent: { url: string; init: RequestInit }[] } {
  const sent: { url: string; init: RequestInit }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init })
      const sse = [
        'data: {"choices":[{"delta":{"content":"root = "}}]}',
        'data: {"choices":[{"delta":{"content":"Screens([])"}}]}',
        'data: [DONE]',
        '',
      ].join('\n')
      return new Response(sse, { headers: { 'Content-Type': 'text/event-stream' } })
    }),
  )
  return { sent }
}

async function deltas(response: Response): Promise<string> {
  const text = await response.text()
  return text
    .split('\n\n')
    .map((event) => event.replace(/^data: /, ''))
    .filter(Boolean)
    .map((json) => (JSON.parse(json) as { delta?: string }).delta ?? '')
    .join('')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('/api/config', () => {
  it('reports demo mode without a key, and live mode with one', async () => {
    const request = new Request('http://localhost/api/config')
    expect(await (await call(config, request, {})).json()).toEqual({ demo: true })
    expect(await (await call(config, request, LIVE)).json()).toEqual({ demo: false })
  })
})

describe('without a model key', () => {
  it.each([
    ['/api/screens', screens, { text: 'A letter', facts: [], language: 'en' }],
    ['/api/repair', repair, { program: 'root = Screens([])', violations: [], language: 'en' }],
    ['/api/ask', ask, ASK],
    ['/api/choose', choose, CHOOSE],
    ['/api/extract', extract, { text: 'A letter', language: 'en' }],
  ] as const)('%s refuses with 503 and calls no model', async (path, handler, body) => {
    const model = vi.fn()
    vi.stubGlobal('fetch', model)
    const response = await call(handler, post(path, body), {})
    expect(response.status).toBe(503)
    expect(await response.json()).toHaveProperty('error')
    expect(model).not.toHaveBeenCalled()
  })
})

describe('request guards', () => {
  it('refuses a body that is not JSON', async () => {
    const { sent } = fakeModel()
    expect((await call(ask, post('/api/ask', '{not json'), LIVE)).status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  it.each([
    ['an unknown language', { ...ASK, language: 'xx' }],
    ['no program', { question: 'Why?', facts: [], language: 'en' }],
    ['a question over 2000 characters', { ...ASK, question: 'a'.repeat(2001) }],
  ])('refuses %s with 400', async (_name, body) => {
    const { sent } = fakeModel()
    expect((await call(ask, post('/api/ask', body), LIVE)).status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  it('refuses a letter longer than the text cap', async () => {
    const { sent } = fakeModel()
    const body = { text: 'a'.repeat(MAX_TEXT_CHARS + 1), facts: [], language: 'en' }
    expect((await call(screens, post('/api/screens', body), LIVE)).status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  it('refuses a photo over the size cap with 413', async () => {
    const { sent } = fakeModel()
    const form = new FormData()
    form.append(
      'image',
      new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], 'big.jpg', { type: 'image/jpeg' }),
    )
    form.append('language', 'en')
    const request = new Request('http://localhost/api/extract', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': freshIp() },
      body: form,
    })
    expect((await call(extract, request, LIVE)).status).toBe(413)
    expect(sent).toHaveLength(0)
  })

  it('answers 429 after 30 requests from one address in ten minutes', async () => {
    fakeModel()
    const ip = freshIp()
    for (let i = 0; i < 30; i += 1) {
      expect((await call(ask, post('/api/ask', ASK, ip), LIVE)).status).toBe(200)
    }
    expect((await call(ask, post('/api/ask', ASK, ip), LIVE)).status).toBe(429)
    expect((await call(ask, post('/api/ask', ASK), LIVE)).status).toBe(200)
  })
})

describe('/api/ask', () => {
  it("sends the letter's words before the screens, and streams the model's deltas back", async () => {
    const { sent } = fakeModel()
    const letter = 'Do not pay if you intend to appeal. Write to PO Box 4471.'
    const response = await call(ask, post('/api/ask', { ...ASK, text: letter }), LIVE)
    expect(response.headers.get('Content-Type')).toContain('text/event-stream')
    expect(await deltas(response)).toBe('root = Screens([])')
    expect(sent).toHaveLength(1)
    expect(sent[0]!.url).toBe('https://gateway.test/v1/chat/completions')
    expect(new Headers(sent[0]!.init.headers).get('Authorization')).toBe('Bearer test-key')
    const body = JSON.parse(String(sent[0]!.init.body)) as {
      messages: { role: string; content: string }[]
    }
    const user = body.messages.find((m) => m.role === 'user')!.content
    expect(user.indexOf(letter)).toBeGreaterThan(-1)
    expect(user.indexOf(letter)).toBeLessThan(user.indexOf('root = Screens([s1])'))
    expect(user).toContain('"How do I appeal?"')
  })

  it('still answers without the letter text, with no letter block', async () => {
    const { sent } = fakeModel()
    await (await call(ask, post('/api/ask', ASK), LIVE)).text()
    const body = JSON.parse(String(sent[0]!.init.body)) as { messages: { content: string }[] }
    expect(body.messages.map((m) => m.content).join('\n')).not.toContain('The letter:\n')
  })
})

describe('/api/choose', () => {
  it('asks in edit mode for the screens of the chosen path, in the language of the reader', async () => {
    const { sent } = fakeModel()
    const response = await call(choose, post('/api/choose', CHOOSE), LIVE)
    expect(await deltas(response)).toBe('root = Screens([])')
    const body = JSON.parse(String(sent[0]!.init.body)) as { messages: { content: string }[] }
    const [system, user] = body.messages.map((m) => m.content)
    expect(system).toContain('chose "Appeal the fine"')
    expect(system).toContain('Write no @Pay button')
    expect(user).toContain(CHOOSE.text)
    expect(user).toContain('Écrivez en français')
  })

  it('refuses a path of an unknown kind', async () => {
    const { sent } = fakeModel()
    const body = { ...CHOOSE, path: { label: 'Pay', kind: 'transfer' } }
    expect((await call(choose, post('/api/choose', body), LIVE)).status).toBe(400)
    expect(sent).toHaveLength(0)
  })
})

describe('the model request', () => {
  it("sends Alibaba's thinking switch to Alibaba only; OpenUI Gateway gets plain Chat Completions", async () => {
    const { sent } = fakeModel()
    await (await call(ask, post('/api/ask', ASK), LIVE)).text()
    await (
      await call(ask, post('/api/ask', ASK), {
        ...LIVE,
        MODEL_BASE_URL: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
      })
    ).text()
    const [gateway, alibaba] = sent.map((s) => JSON.parse(String(s.init.body)) as object)
    expect(gateway).not.toHaveProperty('enable_thinking')
    expect(alibaba).toHaveProperty('enable_thinking', false)
  })

  it('uses OpenUI Gateway and its free model by default', async () => {
    const { sent } = fakeModel()
    await (await call(ask, post('/api/ask', ASK), { MODEL_API_KEY: 'k' })).text()
    expect(sent[0]!.url).toBe('https://api.thesys.dev/v1/chat/completions')
    expect(JSON.parse(String(sent[0]!.init.body))).toHaveProperty(
      'model',
      'google/gemini-3.6-flash-free',
    )
  })
})

describe('/api/extract', () => {
  it('keeps only the facts and deadlines whose numbers the letter prints', async () => {
    const letter = 'Pay 84.00 euros by 8 January 2027. Call 020 914 5520.'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  text: letter + ' Also pay 17 euros by 8 February 2027.',
                  language: 'en',
                  sender: 'Northfield Energy',
                  kind: 'bill',
                  facts: [
                    { kind: 'amount', value: '84 euros', label: 'You must pay' },
                    { kind: 'amount', value: '17 euros', label: 'Not in the letter' },
                    { kind: 'date', value: '2027-01-08', label: 'Pay by' },
                    { kind: 'date', value: '2027-07-08', label: 'Wrong month' },
                  ],
                  deadlines: [
                    { date: '2027-01-08', label: 'Pay by' },
                    { date: '2027-02-08', label: 'Not in the letter' },
                  ],
                  exclusive: 'Paying closes the case for good',
                }),
              },
            },
          ],
        }),
      ),
    )
    const response = await call(
      extract,
      post('/api/extract', { text: letter, language: 'en' }),
      LIVE,
    )
    const result = (await response.json()) as {
      facts: { value: string }[]
      deadlines: { date: string }[]
    }
    expect(result.facts.map((f) => f.value)).toEqual(['84 euros', '2027-01-08'])
    expect(result.deadlines.map((d) => d.date)).toEqual(['2027-01-08'])
    // The letter does not say it, so the reader is not asked to choose.
    expect(result).not.toHaveProperty('exclusive')
  })
  it('counts the last day of a period the letter gives, and drops a day the model counted wrong', async () => {
    const letter =
      'Date of issue: 10 December 2026\nYou can appeal within 28 days of the date of issue.'
    const day = { kind: 'date', value: '2026-12-10', label: 'Date of issue' }
    const content = JSON.stringify({
      text: letter,
      language: 'en',
      sender: 'Brookside Parking',
      kind: 'fine',
      facts: [day, { kind: 'date', value: '2027-01-08', label: 'Appeal by' }],
      deadlines: [{ date: '2027-01-08', label: 'Appeal by' }],
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ choices: [{ message: { content } }] })),
    )
    const request = post('/api/extract', { text: letter, language: 'en' })
    const result = (await (await call(extract, request, LIVE)).json()) as {
      facts: { value: string; label: string }[]
      deadlines: { date: string }[]
    }
    expect(result.facts.map((f) => f.value)).toEqual(['2026-12-10', '2027-01-07'])
    expect(result.facts[1]!.label).toContain('within 28 days of the date of issue')
    expect(result.deadlines.map((d) => d.date)).toEqual(['2027-01-07'])
  })
})

describe('shared model budget', () => {
  it('uses demo mode on a public host without a counter', async () => {
    const request = new Request('https://plain.example/api/config')
    expect(await (await call(config, request, LIVE)).json()).toEqual({ demo: true })
  })

  it('stops requests when a reservation fails', async () => {
    const first = vi.fn().mockResolvedValue(null)
    const bind = vi.fn(() => ({ first }))
    const env = {
      ...LIVE,
      MODEL_BUDGET: { prepare: () => ({ bind }) } as unknown as D1Database,
      MODEL_CALL_LIMIT: '2',
    }
    const request = new Request('https://plain.example/api/ask', post('/api/ask', ASK))
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await call(ask, request, env)).status).toBe(429)
    expect(bind).toHaveBeenCalledWith(2)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe("a visitor's own key", () => {
  const OWN = {
    'X-Model-Key': 'visitor-key',
    'X-Model-Base-Url': 'https://api.provider.dev/v1',
    'X-Model-Name': 'provider/model-1',
    'X-Model-Vision-Name': 'provider/model-1',
  }
  const withKey = (path: string, body: unknown, headers: Record<string, string> = OWN): Request => {
    const request = post(path, body)
    for (const [name, value] of Object.entries(headers)) request.headers.set(name, value)
    return request
  }
  const budget = (): { env: Env; prepare: ReturnType<typeof vi.fn> } => {
    const prepare = vi.fn()
    return {
      prepare,
      env: {
        MODEL_BUDGET: { prepare } as unknown as D1Database,
        MODEL_CALL_LIMIT: '2',
      },
    }
  }

  it('runs live on a site with no key, on the service and model it names, outside the site budget', async () => {
    const { sent } = fakeModel()
    const { env, prepare } = budget()
    const response = await call(ask, withKey('/api/ask', ASK), env)
    expect(await deltas(response)).toBe('root = Screens([])')
    expect(sent[0]!.url).toBe('https://api.provider.dev/v1/chat/completions')
    expect(new Headers(sent[0]!.init.headers).get('Authorization')).toBe('Bearer visitor-key')
    expect(JSON.parse(String(sent[0]!.init.body))).toHaveProperty('model', 'provider/model-1')
    expect(prepare).not.toHaveBeenCalled()
  })

  it('takes the place of the site key for that request only', async () => {
    const { sent } = fakeModel()
    await (await call(ask, withKey('/api/ask', ASK), LIVE)).text()
    await (await call(ask, post('/api/ask', ASK), LIVE)).text()
    expect(new Headers(sent[0]!.init.headers).get('Authorization')).toBe('Bearer visitor-key')
    expect(new Headers(sent[1]!.init.headers).get('Authorization')).toBe('Bearer test-key')
  })

  it.each([
    ['plain http', 'http://api.provider.dev/v1'],
    ['an IP address', 'https://10.0.0.8/v1'],
    ['a local name', 'https://localhost/v1'],
    ['a private network name', 'https://models.internal/v1'],
    ['a port', 'https://api.provider.dev:8443/v1'],
    ['a user in the address', 'https://me:pw@api.provider.dev/v1'],
  ])('refuses %s as the service address, before any call', async (_name, baseUrl) => {
    const { sent } = fakeModel()
    const response = await call(
      ask,
      withKey('/api/ask', ASK, { ...OWN, 'X-Model-Base-Url': baseUrl }),
      {},
    )
    expect(response.status).toBe(400)
    expect(await response.json()).toHaveProperty('reason', 'key-refused')
    expect(sent).toHaveLength(0)
  })

  it('says the key was refused when the service answers 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    )
    const text = await (await call(screens, withKey('/api/screens', SCREENS), {})).text()
    expect(text).toContain('"reason":"key-refused"')
  })

  it('sends a reasoning model the form it takes when the service refuses max_tokens', async () => {
    const sent: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        sent.push(String(init.body))
        if (sent.length === 1)
          return Response.json(
            { error: { message: "Unsupported parameter: 'max_tokens'" } },
            { status: 400 },
          )
        return new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n')
      }),
    )
    expect(await deltas(await call(ask, withKey('/api/ask', ASK), {}))).toBe('ok')
    const retry = JSON.parse(sent[1]!) as object
    expect(retry).toHaveProperty('max_completion_tokens', 4096)
    expect(retry).not.toHaveProperty('max_tokens')
    expect(retry).not.toHaveProperty('temperature')
  })

  it("counts that second try in the site's own budget, and stops when the budget is used up", async () => {
    const first = vi.fn().mockResolvedValueOnce({ used: 1 }).mockResolvedValue(null)
    const env = {
      ...LIVE,
      MODEL_BUDGET: { prepare: () => ({ bind: () => ({ first }) }) } as unknown as D1Database,
      MODEL_CALL_LIMIT: '1',
    }
    const fetch = vi.fn(async () =>
      Response.json({ error: { message: 'temperature is not supported' } }, { status: 400 }),
    )
    vi.stubGlobal('fetch', fetch)
    const text = await (await call(ask, post('/api/ask', ASK), env)).text()
    expect(text).toContain('"reason":"model-refused"')
    expect(first).toHaveBeenCalledTimes(2)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('accepts a stream that ends after its last choice without [DONE]', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            'data: {"choices":[{"delta":{"content":"root"},"finish_reason":null}]}\n\n' +
              'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
          ),
      ),
    )
    expect(await deltas(await call(ask, withKey('/api/ask', ASK), {}))).toBe('root')
  })
})

describe('/api/key', () => {
  const headers = {
    'X-Model-Key': 'visitor-key',
    'X-Model-Base-Url': 'https://api.provider.dev/v1',
  }
  const keyRequest = (extra: Record<string, string> = {}): Request =>
    new Request('http://localhost/api/key', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': freshIp(), ...headers, ...extra },
    })
  const service = (chat: number): { urls: string[] } => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url)
        if (url.endsWith('/models'))
          return Response.json({
            data: [{ id: 'b-chat' }, { id: 'text-embedding-3' }, { id: 'models/a-chat' }],
          })
        return new Response('{}', { status: chat })
      }),
    )
    return { urls }
  }

  it('lists the chat models of the key, and makes no call when no model is named', async () => {
    const { urls } = service(200)
    const result = await (await call(key, keyRequest(), {})).json()
    expect(result).toEqual({ ok: false, models: ['a-chat', 'b-chat'] })
    expect(urls).toEqual(['https://api.provider.dev/v1/models'])
  })

  it('makes one short call to the model it names', async () => {
    const { urls } = service(200)
    const result = await (await call(key, keyRequest({ 'X-Model-Name': 'b-chat' }), {})).json()
    expect(result).toHaveProperty('ok', true)
    expect(urls).toContain('https://api.provider.dev/v1/chat/completions')
  })

  it('says why a model is refused', async () => {
    service(404)
    const result = await (await call(key, keyRequest({ 'X-Model-Name': 'gone' }), {})).json()
    expect(result).toMatchObject({ ok: false, reason: 'model-refused' })
  })

  it('refuses a request without a key', async () => {
    const response = await call(
      key,
      new Request('http://localhost/api/key', { method: 'POST' }),
      LIVE,
    )
    expect(response.status).toBe(400)
  })
})

describe('failure reasons', () => {
  it('names the missing key and the photo that is too big', async () => {
    vi.stubGlobal('fetch', vi.fn())
    expect(await (await call(ask, post('/api/ask', ASK), {})).json()).toHaveProperty(
      'reason',
      'no-key',
    )
    const form = new FormData()
    form.append('image', new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], 'big.jpg'))
    const request = new Request('http://localhost/api/extract', { method: 'POST', body: form })
    expect(await (await call(extract, request, LIVE)).json()).toHaveProperty('reason', 'too-big')
  })

  it('names a letter the model could not read twice', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ choices: [{ message: { content: 'not json' } }] })),
    )
    const response = await call(
      extract,
      post('/api/extract', { text: 'A letter', language: 'en' }),
      LIVE,
    )
    expect(response.status).toBe(502)
    expect(await response.json()).toHaveProperty('reason', 'unreadable')
  })

  it('names a service limit during a stream', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 429 })),
    )
    const text = await (await call(ask, post('/api/ask', ASK), LIVE)).text()
    expect(text).toContain('"reason":"provider-limit"')
  })
})
