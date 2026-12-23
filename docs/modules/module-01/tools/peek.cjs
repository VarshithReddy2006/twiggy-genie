// Quick visual check: sign up and screenshot the discovery screen. Usage: node peek.cjs <url> <out.png> [width] [height]
const path = require('path')
const { chromium } = require(path.join(process.env.PW_DIR, 'node_modules', 'playwright'))
;(async () => {
  const [, , url, out, w = '1366', h = '900'] = process.argv
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: +w, height: +h } })
  const errs = []
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Create Account' }).click()
  await page.getByPlaceholder('Varshith Reddy').fill('Varshith Reddy')
  await page.getByPlaceholder('you@example.com').fill(`peek_${Date.now()}@example.com`)
  await page.getByPlaceholder('Min 6 characters').fill('PeekPass123')
  await page.locator('select').nth(0).selectOption('Hyderabad')
  await page.getByRole('button', { name: 'Create Safe Account' }).click()
  await page.waitForSelector('[data-testid=food-suggestion], [data-testid=discovery-empty], [data-variant=legacy]', { timeout: 20000 })
  await page.waitForTimeout(800)
  await page.screenshot({ path: out })
  console.log('errors:', errs)
  await browser.close()
})()
