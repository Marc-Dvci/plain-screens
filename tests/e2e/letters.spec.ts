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
  await expect(dialog.getByText('GB12 NWBK 6016 1331 9268 19')).toBeVisible()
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
