import { expect, type Page } from '@playwright/test'

export const EXAMPLES = ['northfield', 'riverside', 'hillcrest', 'brookside'] as const
export type ExampleName = (typeof EXAMPLES)[number]

// A tiny valid PNG so pictogram images resolve deterministically in tests.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

/** Serve ARASAAC from fixtures so the e2e run never depends on the live pictogram API. */
export async function mockArasaac(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'))
  await page.route('**/recordings/*.json', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    for (const chunks of [
      json.screens,
      ...json.repairs.map((r: { chunks: unknown[] }) => r.chunks),
      ...json.asks.map((a: { chunks: unknown[] }) => a.chunks),
      ...(json.paths ?? []).flatMap(
        (p: { chunks: unknown[]; repairs: { chunks: unknown[] }[] }) => [
          p.chunks,
          ...p.repairs.map((r) => r.chunks),
        ],
      ),
    ]) {
      for (const chunk of chunks) chunk.t = Math.round(chunk.t / 40)
    }
    await route.fulfill({ json })
  })
  await page.route('https://api.arasaac.org/**', (route) => route.fulfill({ json: [{ id: 6625 }] }))
  await page.route('https://static.arasaac.org/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PIXEL }),
  )
}

/** Open an example letter through the Read page and start the screens. */
export async function openExample(page: Page, name: ExampleName): Promise<void> {
  await page.goto(`/read?example=${name}&demo=1`)
  await page.getByRole('button', { name: 'Make it simple' }).click()
  await page.waitForURL(/\/letter\//)
}

/** Read aloud is disabled while streaming; enabled means the answer has finished. */
export async function waitForScreens(page: Page): Promise<void> {
  await expect(page.locator('.ps-pager-read')).toBeEnabled({ timeout: 150_000 })
}

/** Turn to the last screen using the pager. */
export async function gotoLastScreen(page: Page): Promise<void> {
  const next = page.getByRole('button', { name: 'Next' })
  for (let i = 0; i < 12; i += 1) {
    if (await next.isDisabled()) break
    await next.click()
  }
  await expect(next).toBeDisabled()
}

export async function axeClean(page: Page): Promise<void> {
  // Let the 120ms screen slide finish so axe never samples a mid-fade opacity.
  await page.waitForTimeout(300)
  const AxeBuilder = (await import('@axe-core/playwright')).default
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
}
