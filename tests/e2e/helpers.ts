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

/** The ask input is disabled while streaming; enabled means the answer has finished. */
export async function waitForScreens(page: Page): Promise<void> {
  await expect(page.locator('#ask-input')).toBeEnabled({ timeout: 150_000 })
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
