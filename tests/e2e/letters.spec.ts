import { expect, test } from '@playwright/test'
import { EXAMPLES, gotoLastScreen, mockArasaac, openExample, waitForScreens } from './helpers'

for (const name of EXAMPLES) {
  test(`${name}: photo → simple screens, one idea per screen`, async ({ page }) => {
    await mockArasaac(page)
    await openExample(page, name)
    await waitForScreens(page)

    // The first screen shows a big picture and a short title.
    await expect(page.locator('.ps-screen-pic').first()).toBeVisible()
    await expect(page.locator('.ps-title').first()).toBeVisible()
    await expect(page.locator('.ps-pager-count')).toContainText('1 of')

    // Every screen has a pictogram and at most a handful of lines.
    const lineCount = await page.locator('.ps-screen .ps-line, .ps-screen .ps-fact').count()
    expect(lineCount).toBeLessThanOrEqual(5)

    // Turning to the end reaches the "What to do" screen with actions.
    await gotoLastScreen(page)
    await expect(page.locator('.ps-title').first()).toContainText('What to do')
    await expect(page.locator('.ps-bigbtn').first()).toBeVisible()
  })
}

test('northfield: the pay helper shows the amount and bank details', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await page
    .getByRole('button', { name: /Pay now/i })
    .first()
    .click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.ps-pay-amount')).toContainText('84')
  await expect(dialog.getByText('IE29 AIBK 9311 5212 3456 78')).toBeVisible()
  // Copy button present for the IBAN.
  await expect(dialog.getByRole('button', { name: /Copy/i }).first()).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).first().click()
  await expect(dialog).toBeHidden()
})

test('northfield: asking appends a new screen after the current one', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  const before = await page.locator('.ps-pager-count').textContent()
  // Use the recorded suggestion so the demo replays a real answer.
  await page.getByRole('button', { name: 'What happens if I pay late?' }).click()
  await waitForScreens(page)
  const after = await page.locator('.ps-pager-count').textContent()
  expect(after).not.toBe(before)
  // We landed on the appended answer screen.
  await expect(page.locator('.ps-pager-count')).not.toContainText('1 of')
})

test('a letter can be marked done and shows on the home list', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'riverside')
  await waitForScreens(page)
  await gotoLastScreen(page)
  await page
    .getByRole('button', { name: /I am done/i })
    .first()
    .click()
  await expect(page.locator('.ps-done-banner')).toBeVisible()
  await page.goto('/?demo=1')
  await expect(page.getByText('Riverside Health Centre').first()).toBeVisible()
})

test('the first screen opens at its top, even after scrolling down to "Make it simple"', async ({
  page,
}) => {
  await mockArasaac(page)
  await page.goto('/read?example=northfield&demo=1')
  await page.locator('.ps-preview, img').first().waitFor()
  await page.mouse.wheel(0, 2000)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Make it simple' }).click()
  await page.waitForURL(/\/letter\//)
  await expect(page.locator('.ps-title').first()).toBeVisible()
  // While the screens stream in and after: the reader sees the top of the first screen.
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await waitForScreens(page)
  await expect(page.locator('.ps-title').first()).toBeInViewport()
})

test('demo mode answers the questions it has, and says so for any other question', async ({
  page,
}) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  const before = await page.locator('.ps-pager-count').textContent()
  await page.locator('#ask-input').fill('Can I pay with coins?')
  await page.locator('#ask-input').press('Enter')
  await expect(page.locator('.ps-status')).toContainText('choose one of the questions below')
  // No answer to another question was replayed in its place.
  await expect(page.locator('.ps-pager-count')).toHaveText(before ?? '')
})

test('"I do not understand this" adds a simpler screen after the current one', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'riverside')
  await waitForScreens(page)
  const total = Number((await page.locator('.ps-pager-count').textContent())?.split(' of ')[1])
  await page.getByRole('button', { name: 'I do not understand this' }).click()
  await waitForScreens(page)
  await expect(page.locator('.ps-pager-count')).toContainText('2 of')
  const after = Number((await page.locator('.ps-pager-count').textContent())?.split(' of ')[1])
  expect(after).toBeGreaterThan(total)
})

test('brookside: rules broken by an answer are repaired, and the reader is told', async ({
  page,
}) => {
  await mockArasaac(page)
  await openExample(page, 'brookside')
  await waitForScreens(page)
  // The answer put two sentences on one line: edit mode gives each its own.
  await page.getByRole('button', { name: 'Help me choose', exact: true }).click()
  await expect(page.locator('.ps-status[data-repair="true"]')).toHaveText(
    '1 sentence was made shorter',
  )
  await waitForScreens(page)
  await expect(page.locator('.ps-line', { hasText: 'Paying closes the case.' })).toHaveText(
    'Paying closes the case.',
  )
  await expect(page.locator('body')).not.toContainText('PCN')
})

test('while an answer streams its words show and its numbers wait for the check', async ({
  page,
}) => {
  await mockArasaac(page)
  await page.route('**/recordings/northfield.json', async (route) => {
    const d = await (await route.fetch()).json()
    d.screens = [
      { t: 0, delta: d.finalProgram },
      { t: 2500, delta: '\n' },
    ]
    await route.fulfill({ json: d })
  })
  await openExample(page, 'northfield')
  const facts = page.locator('.ps-fact')
  await expect(facts.first()).toContainText('You must pay')
  await expect(facts.first()).not.toContainText('84')
  await expect(facts.first().locator('.ps-mask')).toBeVisible()
  await waitForScreens(page)
  await expect(facts.first()).toContainText('84 euros')
  await expect(page.locator('.ps-mask')).toHaveCount(0)
})

test('a letter that cannot be opened says so and offers the way back', async ({ page }) => {
  await mockArasaac(page)
  await page.route('**/recordings/northfield.json', (route) => route.fulfill({ status: 500 }))
  await openExample(page, 'northfield')
  await expect(page.getByRole('status')).toContainText('Something went wrong')
  await page.getByRole('button', { name: 'My letters' }).click()
  await expect(page).toHaveURL(/\/(\?.*)?$/)
})

test('the letter itself can be shown beside its screens', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await page.getByRole('button', { name: 'Show the letter' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Northfield Energy')
  await expect(dialog).toContainText('IE29 AIBK')
  await dialog.getByRole('button', { name: /Close/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('read aloud says an amount as the screen shows it', async ({ page }) => {
  await page.addInitScript(() => {
    const spoken: string[] = []
    ;(window as unknown as { spoken: string[] }).spoken = spoken
    window.speechSynthesis.speak = (utterance: SpeechSynthesisUtterance) => {
      spoken.push(utterance.text)
    }
  })
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await expect(page.locator('.ps-fact').first()).toContainText('84 euros')
  await page.getByRole('button', { name: 'Read aloud' }).click()
  const spoken = (
    await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)
  ).join(' ')
  expect(spoken).toContain('84 euros')
  expect(spoken).not.toContain('84.00')
})

test('read aloud speaks everything on the screen, checklist items included', async ({ page }) => {
  await page.addInitScript(() => {
    const spoken: string[] = []
    ;(window as unknown as { spoken: string[] }).spoken = spoken
    window.speechSynthesis.speak = (utterance: SpeechSynthesisUtterance) => {
      spoken.push(utterance.text)
    }
  })
  await mockArasaac(page)
  await openExample(page, 'riverside')
  await waitForScreens(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('.ps-checklist')).toBeVisible()
  await page.getByRole('button', { name: 'Read aloud' }).click()
  const spoken = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)
  const items = await page.locator('.ps-check-row span').allTextContents()
  expect(items.length).toBeGreaterThan(0)
  for (const item of items) expect(spoken.join(' ')).toContain(item)
})

test('a letter can be removed from the home list after a confirmation', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await page.goto('/?demo=1')
  await expect(page.locator('.ps-letter-item')).toHaveCount(1)
  // The next step pairs the amount with its own date, from the screens' Pay button.
  await expect(page.locator('.ps-letter-status')).toContainText('84 euros')
  // The confirmation is in the page: "Keep it" closes it and keeps the letter, "Yes, remove it" removes it.
  await page.getByRole('button', { name: /Remove/ }).click()
  await expect(page.getByText(/^Remove the letter from Northfield Energy/)).toBeVisible()
  await page.getByRole('button', { name: 'Keep it' }).click()
  await expect(page.locator('.ps-letter-item')).toHaveCount(1)
  await page.getByRole('button', { name: /Remove/ }).click()
  await page.getByRole('button', { name: 'Yes, remove it' }).click()
  await expect(page.locator('.ps-letter-item')).toHaveCount(0)
})

test('a question asked on the last screen opens its answer', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await gotoLastScreen(page)
  const before = await page.locator('.ps-screen').innerText()
  await page.getByRole('button', { name: 'What happens if I pay late?' }).click()
  await expect(page.locator('.ps-screen')).not.toHaveText(before)
  await waitForScreens(page)
  await expect(page.locator('.ps-screen')).toContainText(/late/i)
})
