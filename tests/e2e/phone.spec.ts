import { expect, test } from '@playwright/test'
import { mockArasaac, openExample, waitForScreens } from './helpers'

// Runs on the phone project only (playwright.config.ts): one message per full screen, like a platform sign.
test('on a phone, the first screen fits without scrolling: picture, title, amount and date', async ({
  page,
}) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await expect(page.locator('.ps-screen-pic').first()).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.ps-title').first()).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.ps-fact').nth(0)).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.ps-fact').nth(1)).toBeInViewport({ ratio: 1 })
})
