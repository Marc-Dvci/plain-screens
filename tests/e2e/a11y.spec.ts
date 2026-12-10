import { test } from '@playwright/test'
import {
  axeClean,
  EXAMPLES,
  gotoLastScreen,
  mockArasaac,
  openExample,
  waitForScreens,
} from './helpers'

test('home is accessible', async ({ page }) => {
  await page.goto('/?demo=1')
  await axeClean(page)
})

test('home with a letter and its remove confirmation open is accessible', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await page.goto('/?demo=1')
  await page.getByRole('button', { name: /Remove/ }).click()
  await page.getByRole('button', { name: 'Keep it' }).waitFor()
  await axeClean(page)
})

test('read page is accessible', async ({ page }) => {
  await page.goto('/read?example=northfield&demo=1')
  await page.locator('.ps-preview img').waitFor()
  await axeClean(page)
})

test('how page is accessible', async ({ page }) => {
  await page.goto('/how?demo=1')
  await axeClean(page)
})

for (const name of EXAMPLES) {
  test(`${name}: every screen is accessible`, async ({ page }) => {
    await mockArasaac(page)
    await openExample(page, name)
    await waitForScreens(page)
    await axeClean(page)
    const next = page.getByRole('button', { name: 'Next' })
    while (!(await next.isDisabled())) {
      await next.click()
      await axeClean(page)
    }
  })
}

test('northfield: the helper screen is accessible', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await gotoLastScreen(page)
  await page
    .getByRole('button', { name: /Ask a helper/i })
    .first()
    .click()
  await page.getByRole('dialog').waitFor()
  await axeClean(page)
})

test('northfield: the words of the letter are accessible', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await page.getByRole('button', { name: 'Show the letter' }).click()
  await page.getByRole('dialog').waitFor()
  await axeClean(page)
})

test('northfield: pay helper is accessible', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await page
    .getByRole('button', { name: /Pay now/i })
    .first()
    .click()
  await page.getByRole('dialog').waitFor()
  await axeClean(page)
})
