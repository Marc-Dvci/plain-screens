import { expect, test, type Page } from '@playwright/test'
import { axeClean, mockArasaac } from './helpers'

// The site runs with no key of its own; a visitor brings theirs. The server is mocked: these tests check what the
// browser sends and what the reader sees.

const sse = (event: object): string => 'data: ' + JSON.stringify(event) + '\n\n'

async function siteWithoutKey(page: Page): Promise<void> {
  await mockArasaac(page)
  await page.route('**/api/config', (route) => route.fulfill({ json: { demo: true } }))
}

async function saveKey(page: Page): Promise<void> {
  await page.route('**/api/key', (route) => {
    const headers = route.request().headers()
    return route.fulfill({
      json: headers['x-model-name']
        ? { ok: true, models: ['gpt-small', 'gpt-large'] }
        : { ok: false, models: ['gpt-small', 'gpt-large'] },
    })
  })
  await page.goto('/key')
  await page.getByLabel('Model service').selectOption('openai')
  await page.getByLabel('Key', { exact: true }).fill('sk-visitor')
  await page.getByRole('button', { name: 'Check and save' }).click()
  await expect(
    page.locator('.ps-notice', { hasText: 'Choose a model, then check again.' }),
  ).toBeVisible()
  await page.getByLabel('Model', { exact: true }).selectOption('gpt-small')
  await page.getByRole('button', { name: 'Check and save' }).click()
  await expect(page.getByText('The key works. Your letters are read live now.')).toBeVisible()
}

test('a visitor adds their own key, and their letter is read live with it', async ({ page }) => {
  await siteWithoutKey(page)
  await page.goto('/read')
  await expect(page.getByText('Take a photo')).toHaveCount(0)
  await page.getByRole('link', { name: 'Read your own letter with a model key' }).click()
  await expect(page).toHaveURL(/\/key$/)
  await saveKey(page)
  expect(await page.evaluate(() => sessionStorage.getItem('ps-own-key'))).toContain('gpt-small')
  expect(await page.evaluate(() => localStorage.getItem('ps-own-key'))).toBeNull()

  const sent: Record<string, string>[] = []
  await page.route('**/api/extract', (route) => {
    sent.push(route.request().headers())
    return route.fulfill({
      json: {
        text: 'Bring your library card on Monday.',
        language: 'en',
        sender: 'Library',
        kind: 'other',
        facts: [],
        deadlines: [],
      },
    })
  })
  await page.route('**/api/screens', (route) => {
    sent.push(route.request().headers())
    const delta =
      'root = Screens([s])\ns = Screen(Picture("letter"), "Library", [Line("Bring your card.")])'
    return route.fulfill({
      contentType: 'text/event-stream',
      body: sse({ delta }) + sse({ done: true }),
    })
  })
  await page.getByRole('link', { name: 'Read a letter' }).click()
  await expect(page.getByText('Take a photo')).toBeVisible()
  await page.locator('#paste').fill('Bring your library card on Monday.')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Make it simple' }).click()
  await expect(page.locator('.ps-screen')).toContainText('Bring your card.')
  expect(sent).toHaveLength(2)
  for (const headers of sent) {
    expect(headers['x-model-key']).toBe('sk-visitor')
    expect(headers['x-model-base-url']).toBe('https://api.openai.com/v1')
    expect(headers['x-model-name']).toBe('gpt-small')
  }

  await page.goto('/key')
  await expect(page.getByText('Your key is in use, with gpt-small.')).toBeVisible()
  await page.getByRole('button', { name: 'Forget my key' }).click()
  await expect(page.getByText('The key is gone from this browser.')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('ps-own-key'))).toBeNull()
})

test('a refused key says so, and points to the key page instead of trying again', async ({
  page,
}) => {
  await siteWithoutKey(page)
  await saveKey(page)
  await page.route('**/api/extract', (route) =>
    route.fulfill({
      json: {
        text: 'Bring your card.',
        language: 'en',
        sender: 'Library',
        kind: 'other',
        facts: [],
        deadlines: [],
      },
    }),
  )
  await page.route('**/api/screens', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: sse({ error: 'Model request failed (401)', reason: 'key-refused' }),
    }),
  )
  await page.goto('/read')
  await page.locator('#paste').fill('Bring your card.')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Make it simple' }).click()
  await expect(
    page.getByText('The model service did not accept the key. Check the key.'),
  ).toBeVisible()
  const status = page.locator('.ps-status')
  await expect(status.getByRole('link', { name: 'Model key' })).toBeVisible()
  await expect(status.getByText('Try again')).toHaveCount(0)
})

test('a letter the model could not read says what to do next', async ({ page }) => {
  await siteWithoutKey(page)
  await saveKey(page)
  await page.route('**/api/extract', (route) =>
    route.fulfill({
      status: 502,
      json: { error: 'The letter could not be read. Try again.', reason: 'unreadable' },
    }),
  )
  await page.goto('/read')
  await page.locator('#paste').fill('Some words')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Make it simple' }).click()
  await expect(
    page.getByText('We could not read this letter. Take a sharper photo, or paste the words.'),
  ).toBeVisible()
})

test('an example letter answers an unrecorded question only with the visitor key', async ({
  page,
}) => {
  await siteWithoutKey(page)
  let asked = 0
  await page.route('**/api/ask', (route) => {
    asked++
    const delta =
      'root = Screens([s9])\ns9 = Screen(Picture("question"), "Your answer", [Line("Ask the council.")])'
    return route.fulfill({
      contentType: 'text/event-stream',
      body: sse({ delta }) + sse({ done: true }),
    })
  })
  await page.route('**/api/repair', (route) =>
    route.fulfill({ contentType: 'text/event-stream', body: sse({ done: true }) }),
  )
  await page.goto('/read?example=northfield')
  await page.getByRole('button', { name: 'Make it simple' }).click()
  await expect(page.locator('.ps-pager-read')).toBeEnabled({ timeout: 150_000 })
  await page.getByPlaceholder('Type your question').fill('Who reads my meter?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('In this demo, choose one of the questions below.')).toBeVisible()
  expect(asked).toBe(0)

  await saveKey(page)
  await page.goto('/read?example=northfield')
  await page.getByRole('button', { name: 'Continue this letter' }).click()
  await expect(page.locator('.ps-pager-read')).toBeEnabled({ timeout: 150_000 })
  await page.getByPlaceholder('Type your question').fill('Who reads my meter?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.locator('.ps-screen')).toContainText('Ask the council.')
  expect(asked).toBe(1)
})

test('the key page is accessible, empty and with a key in use', async ({ page }) => {
  await siteWithoutKey(page)
  await page.goto('/key')
  await axeClean(page)
  await saveKey(page)
  await axeClean(page)
})
