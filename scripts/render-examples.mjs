// Renders each example HTML letter to a PNG so the photo path can be demonstrated.
// Run: npm run render-examples  (needs: npx playwright install chromium)
import { chromium } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const examplesDir = path.join(here, '..', 'web', 'public', 'examples')
const names = ['northfield', 'riverside', 'hillcrest', 'brookside']

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 800, height: 1130 }, deviceScaleFactor: 2 })
for (const name of names) {
  await page.goto(`file://${path.join(examplesDir, `${name}.html`)}`)
  await page.waitForLoadState('load')
  await page.screenshot({ path: path.join(examplesDir, `${name}.png`), fullPage: true })
  console.log(`rendered ${name}.png`)
}
await browser.close()
