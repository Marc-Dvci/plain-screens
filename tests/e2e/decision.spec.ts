import { expect, test, type Page } from '@playwright/test'
import { axeClean, gotoLastScreen, mockArasaac, openExample, waitForScreens } from './helpers'
import type { Recording } from '../../shared/types'

const PATHS = ['Pay the fine', 'Appeal the fine', 'Help me choose'] as const
const choose = async (page: Page, path: (typeof PATHS)[number]): Promise<void> => {
  await page.getByRole('button', { name: path, exact: true }).click()
  await expect(page.locator('.ps-change')).toBeVisible({ timeout: 60_000 })
  await waitForScreens(page)
}

test('the reader chooses first: no payment button exists before, even while the screens stream', async ({
  page,
}) => {
  await mockArasaac(page)
  await page.addInitScript(() => {
    const seen: string[] = []
    ;(window as unknown as { seen: string[] }).seen = seen
    new MutationObserver(() => {
      document.querySelectorAll('.ps-bigbtn').forEach((b) => seen.push(b.textContent ?? ''))
    }).observe(document, { subtree: true, childList: true })
  })
  await openExample(page, 'brookside')
  await waitForScreens(page)
  for (const path of PATHS)
    await expect(page.getByRole('button', { name: path, exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('.ps-title')).toContainText('What to do')
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  expect(seen.filter((label) => /pay/i.test(label))).toEqual([])
})

test('appeal replaces payment, exposes source and resumes at the next unchecked step', async ({
  page,
}) => {
  await mockArasaac(page)
  await openExample(page, 'brookside')
  await waitForScreens(page)
  await choose(page, 'Appeal the fine')
  await axeClean(page)
  await expect(page.getByText('Pay now')).toHaveCount(0)
  const steps = await page.locator('.ps-check-row span').allTextContents()
  await page.getByRole('checkbox').first().check()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByText('Show source', { exact: true }).first().click()
  await expect(page.locator('mark')).toContainText('88421376')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'My letters' }).click()
  await page.reload()
  const resume = page.locator('.ps-letter-row')
  await expect(resume).toContainText(`Appeal the fine. Next: ${steps[1]}`)
  await resume.click()
  await expect(page.getByRole('checkbox').first()).toBeChecked()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('.ps-screen')).toContainText('PO Box 4471')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: /Ask a helper/ }).click()
  const note = page.getByRole('dialog').locator('textarea')
  await expect(note).toHaveValue(/88421376/)
  await expect(note).toHaveValue(new RegExp(steps[1]!.replace(/[.]/g, '\\.')))
  expect(await note.inputValue()).not.toContain(steps[0]!)
  await note.fill('Please read my letter.')
  await expect(note).toHaveValue('Please read my letter.')
  await axeClean(page)
})

test('the last day to appeal is counted for the reader, sourced, and goes to the calendar', async ({
  page,
}) => {
  await mockArasaac(page)
  await openExample(page, 'brookside')
  await waitForScreens(page)
  await choose(page, 'Appeal the fine')
  await page.getByRole('button', { name: 'Next' }).click()
  // The notice prints 10 December and "within 28 days", never the day itself.
  const last = page.locator('.ps-fact', { hasText: 'Thursday 7 January' })
  await expect(last).toContainText('in 26 days')
  await expect(page.locator('.ps-screen')).not.toContainText('10 December')
  await last.getByText('Show source', { exact: true }).click()
  await expect(page.locator('mark')).toHaveText(
    /^You must either pay .* within 28 days of the date of issue of this notice$/,
  )
  await expect(page.locator('mark')).toBeInViewport()
  await expect(page.locator('.ps-counted')).toHaveText(
    'We counted from Thursday 10 December. The last day is Thursday 7 January.',
  )
  await axeClean(page)
  await page.keyboard.press('Escape')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Add to my calendar' }).click()
  const file = await download
  const text = await (await import('node:fs/promises')).readFile(await file.path(), 'utf8')
  expect(text).toContain('DTSTART;VALUE=DATE:20270107')
})

test('the choice can change, and each path keeps its own screens and ticks', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'brookside')
  await waitForScreens(page)
  await choose(page, 'Appeal the fine')
  await page.getByRole('checkbox').first().check()
  await page.getByRole('button', { name: 'Change my choice' }).click()
  await expect(page.locator('.ps-change')).toHaveCount(0)
  await choose(page, 'Pay the fine')
  for (const box of await page.getByRole('checkbox').all()) await expect(box).not.toBeChecked()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByText('Pay now').click()
  await expect(page.getByRole('dialog')).toContainText('30 euros')
  await expect(page.getByRole('dialog').locator('a')).toHaveCount(0)
  await axeClean(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Change my choice' }).click()
  // Written before, so it is back at once.
  await page.getByRole('button', { name: 'Appeal the fine', exact: true }).click()
  await expect(page.locator('.ps-change')).toBeVisible({ timeout: 500 })
  await expect(page.getByRole('checkbox').first()).toBeChecked()
})

test('the comparison shows both paths and ends on the same choice', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'brookside')
  await waitForScreens(page)
  await page.getByRole('button', { name: 'Help me choose', exact: true }).scrollIntoViewIfNeeded()
  await page.mouse.wheel(0, 400)
  await choose(page, 'Help me choose')
  // A new path starts at the top of its first screen.
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expect(page.locator('.ps-screen')).toContainText('30 euros')
  await axeClean(page)
  // Each side says until when.
  await expect(page.locator('.ps-screen')).toContainText('Thursday 24 December')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('.ps-screen')).toContainText('Thursday 7 January')
  await gotoLastScreen(page)
  await expect(page.locator('.ps-choice-option')).toHaveText(['Pay the fine', 'Appeal the fine'])
  await page.getByRole('button', { name: 'Appeal the fine', exact: true }).click()
  await waitForScreens(page)
  await expect(page.locator('.ps-pager-count')).toContainText('1 of')
  await expect(page.locator('.ps-choice-option')).toHaveCount(0)
})

test('opening an example again continues it instead of adding a copy', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'brookside')
  await waitForScreens(page)
  await choose(page, 'Appeal the fine')
  await page.goto('/read?example=brookside&demo=1')
  await page.getByRole('button', { name: 'Continue this letter' }).click()
  await expect(page.locator('.ps-change')).toBeVisible()
  await page.goto('/?demo=1')
  await expect(page.locator('.ps-letter-item')).toHaveCount(1)
  await page.goto('/read?example=brookside&demo=1')
  await page.getByRole('button', { name: 'Start again' }).click()
  await waitForScreens(page)
  await expect(page.locator('.ps-choice-option')).toHaveCount(3)
  await page.goto('/?demo=1')
  await expect(page.locator('.ps-letter-item')).toHaveCount(1)
  await expect(page.locator('.ps-letter-status')).toHaveText('Choose what to do')
})

test('reopening a discount after its last day withdraws the payment action', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'brookside')
  await waitForScreens(page)
  await choose(page, 'Pay the fine')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Pay now')).toBeVisible()
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00Z'))
  await page.reload()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('.ps-screen')).toContainText('yesterday')
  await expect(page.getByText('Pay now')).toHaveCount(0)
  await expect(page.locator('.ps-screen-scroll')).toContainText('Check the original letter')
})

test('an unchecked amount cannot open the helper or start speech during a repair', async ({
  page,
}) => {
  await mockArasaac(page)
  await page.route('**/recordings/northfield.json', async (route) => {
    const d = (await (await route.fetch()).json()) as Recording
    const wrong = d.finalProgram.replace('@Pay("84.00 euros"', '@Pay("91 euros"')
    d.screens = [
      { t: 0, delta: wrong },
      { t: 1500, delta: '\n' },
    ]
    d.repairs = [
      {
        violations: [],
        chunks: [
          { t: 300, delta: d.finalProgram.split('\n').find((l) => l.startsWith('b1 = '))! + '\n' },
        ],
      },
    ]
    await route.fulfill({ json: d })
  })
  await openExample(page, 'northfield')
  const btn = page.getByText('Pay now')
  await expect(btn).toBeDisabled()
  await expect(page.locator('.ps-pager-read')).toBeDisabled()
  await btn.dispatchEvent('click')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await waitForScreens(page)
  await btn.click()
  await expect(page.locator('.ps-pay-amount')).toContainText('84 euros')
  await expect(page.locator('a[href^="tel:"],a[href*=".example"]')).toHaveCount(0)
})

test('an example can be replaced by a new notice in French or Arabic on this device', async ({
  page,
}) => {
  await mockArasaac(page)
  const calls: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'POST') calls.push(req.url())
  })
  for (const [lang, notice, keyword] of [
    ['fr', 'Votre livre est disponible à la bibliothèque.', 'livre'],
    ['ar', 'كتابك متاح في المكتبة.', 'كتابك'],
  ] as const) {
    await page.goto('/read?example=northfield&demo=1')
    await page.locator('#paste').fill(notice)
    await page.locator('#read-language').selectOption(lang)
    await page.locator('button.ps-btn-primary').click()
    await expect(page.locator('.ps-letter')).toHaveAttribute('lang', lang)
    await expect(page.locator('.ps-letter')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
    await expect(page.locator('.ps-screen')).toContainText(notice)
    await expect(page.locator('body')).not.toContainText('Northfield')
    await page.locator('#find').fill(keyword)
    await page.locator('#find').press('Enter')
    await expect(page.locator('mark')).toHaveText(notice)
  }
  expect(calls).toEqual([])
})

test('the calendar download keeps clinic wall time and location', async ({ page }) => {
  await mockArasaac(page)
  await openExample(page, 'riverside')
  await waitForScreens(page)
  const download = page.waitForEvent('download')
  await page.getByText('Add to my calendar').click()
  const file = await download
  const text = await (await import('node:fs/promises')).readFile(await file.path(), 'utf8')
  expect(text).toContain('DTSTART:20270106T093000\r\n')
  expect(text).toContain('LOCATION:Room 12\\, Ground Floor\\, Riverside Health Centre')
})

test('the main action clears the fixed pager at 390 by 844', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockArasaac(page)
  await openExample(page, 'northfield')
  await waitForScreens(page)
  const button = await page.locator('.ps-bigbtn').first().boundingBox()
  const pager = await page.locator('.ps-pager').boundingBox()
  expect(button!.y + button!.height).toBeLessThan(pager!.y)
})

test('a different printed price in the example cannot unlock the discount', async ({ page }) => {
  await mockArasaac(page)
  await page.route('**/recordings/brookside.json', async (route) => {
    const d = (await (await route.fetch()).json()) as Recording
    const pay = d.paths!.find(({ path }) => path.kind === 'pay')!
    const dearer = (chunks: typeof pay.chunks) => [
      {
        t: 0,
        delta: chunks
          .map((c) => c.delta)
          .join('')
          .replaceAll('30 euros', '60 euros'),
      },
    ]
    pay.chunks = dearer(pay.chunks)
    pay.repairs = pay.repairs.map((repair) => ({ ...repair, chunks: dearer(repair.chunks) }))
    await route.fulfill({ json: d })
  })
  await openExample(page, 'brookside')
  await waitForScreens(page)
  await choose(page, 'Pay the fine')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('.ps-screen')).toContainText('60 euros')
  await expect(page.getByText('Pay now')).toHaveCount(0)
  await expect(page.locator('.ps-screen-scroll')).toContainText('Check the original letter')
})

test('an interrupted live repair never releases the draft', async ({ page }) => {
  await mockArasaac(page)
  const recording = await page.request.get('/recordings/northfield.json')
  const d = (await recording.json()) as Recording
  const sse = (event: object) => 'data: ' + JSON.stringify(event) + '\n\n'
  const wrong = d.finalProgram.replace('@Pay("84.00 euros"', '@Pay("91 euros"')
  await page.route('**/api/config', (route) => route.fulfill({ json: { demo: false } }))
  await page.route('**/api/extract', (route) => route.fulfill({ json: d.extract }))
  await page.route('**/api/screens', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: sse({ delta: wrong }) + sse({ done: true }),
    }),
  )
  await page.route('**/api/repair', (route) =>
    route.fulfill({ contentType: 'text/event-stream', body: sse({ delta: 'b1 = BigButton(' }) }),
  )
  await page.goto('/read')
  await page.locator('#paste').fill(d.extract.text)
  const submit = page.getByRole('button', { name: 'Make it simple' })
  await expect(submit).toBeDisabled()
  await page.getByRole('checkbox').check()
  await submit.click()
  await expect(page.getByText('Try again')).toBeVisible()
  await expect(page.locator('.ps-pager-read')).toBeDisabled()
  await expect(page.locator('.ps-bigbtn, a[href^="tel:"], [role="dialog"]')).toHaveCount(0)
})

test('a live photo waits for transcript review and uses corrected text', async ({ page }) => {
  await mockArasaac(page)
  const recording = await page.request.get('/recordings/northfield.json')
  const d = (await recording.json()) as Recording
  const image = await (await page.request.get('/examples/northfield.png')).body()
  let shared = ''
  let reads = 0
  await page.route('**/api/config', (route) => route.fulfill({ json: { demo: false } }))
  await page.route('**/api/extract', (route) => {
    reads++
    const text = reads === 1 ? 'Check the library notice.' : route.request().postDataJSON().text
    return route.fulfill({
      json: { ...d.extract, sender: 'Library', kind: 'other', text, facts: [], deadlines: [] },
    })
  })
  await page.route('**/api/screens', (route) => {
    shared = route.request().postDataJSON().text
    const delta =
      'root = Screens([s])\ns = Screen(Picture("letter"), "Library", [Line("Bring your card.")])'
    return route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: ' + JSON.stringify({ delta }) + '\n\ndata: {"done":true}\n\n',
    })
  })
  await page.goto('/read')
  await page
    .locator('input[type=file]')
    .last()
    .setInputFiles({ name: 'letter.png', mimeType: 'image/png', buffer: image })
  await page.getByRole('checkbox').check()
  const submit = page.getByRole('button', { name: 'Make it simple' })
  await submit.click()
  await expect(page.locator('textarea').nth(1)).toHaveValue('Check the library notice.')
  expect(shared).toBe('')
  await page.locator('textarea').last().fill('Bring your card.')
  await submit.click()
  await expect(page.locator('.ps-screen')).toContainText('Bring your card.')
  expect(shared).toBe('Bring your card.')
  expect(reads).toBe(2)
})

test('source shows the printed payment condition and remains reachable with large type', async ({
  page,
}) => {
  await mockArasaac(page)
  await page.setViewportSize({ width: 320, height: 640 })
  await openExample(page, 'northfield')
  await waitForScreens(page)
  await page.addStyleTag({ content: ':root {--body:32px;--fact:52px;--title:45px}' })
  await page.getByText('Show source', { exact: true }).first().click()
  await expect(page.locator('mark')).toContainText('Total amount due')
  await expect(page.locator('mark')).toContainText('Pay by 8 January 2027')
  await page.keyboard.press('Escape')
  await page.getByText('Pay now').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Show the letter').click()
  await expect(dialog.locator('blockquote')).toContainText('84.00 euros')
  await page.keyboard.press('Escape')
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(overflow).toBe(false)
})

test('Show source brings the printed words into view, wherever the letter prints them', async ({
  page,
}) => {
  await mockArasaac(page)
  await openExample(page, 'brookside')
  await waitForScreens(page)
  await choose(page, 'Appeal the fine')
  await page.getByRole('button', { name: 'Next' }).click()
  const address = page.locator('.ps-fact', { hasText: 'PO Box 4471' })
  await address.getByText('Show source', { exact: true }).click()
  await expect(page.locator('mark')).toContainText('PO Box 4471')
  await expect(page.locator('mark')).toBeInViewport()
  await page.waitForTimeout(400)
  await expect(page.locator('mark')).toBeInViewport()
})

test('a full paste box says so', async ({ page }) => {
  await page.goto('/read?demo=1')
  await expect(page.locator('#paste')).toHaveAttribute('maxlength', '3000')
  await expect(page.getByRole('status').filter({ hasText: 'The box is full' })).toHaveCount(0)
  await page.locator('#paste').fill('Pay 30 euros by 24 December 2026. '.repeat(100))
  await expect(page.locator('#paste')).toHaveValue(/^Pay 30 euros/)
  expect((await page.locator('#paste').inputValue()).length).toBe(3000)
  await expect(
    page.getByText('The box is full. Paste only the part with the amounts and dates.'),
  ).toBeInViewport()
})
