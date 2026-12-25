const path = require('path')
const fs = require('fs')
const { chromium } = require(path.join(process.env.TEMP, 'pwaudit', 'node_modules', 'playwright'))

const FRONTEND = process.env.M02_FRONTEND || 'http://localhost:4173'
const BACKEND = process.env.M02_BACKEND || 'http://localhost:8012'
const OUT = path.join(__dirname, '..', 'screenshots')
fs.mkdirSync(OUT, { recursive: true })

const VIEWPORTS = [
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1366', width: 1366, height: 768 },
  { name: '1920', width: 1920, height: 1080 },
]

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const results = []
  let failures = 0
  function check(label, cond, detail = '') {
    results.push({ label, pass: Boolean(cond), detail })
    if (!cond) failures++
    console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`)
  }

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
    const page = await context.newPage()
    const consoleErrors = []
    const failedReqs = []
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
    page.on('requestfailed', (req) => failedReqs.push(`${req.method()} ${req.url()}: ${req.failure()?.errorText}`))

    // Seed & sign in via demo profile
    await page.goto(FRONTEND, { waitUntil: 'networkidle' })
    await page.getByText('Ananya').first().click()
    await page.waitForSelector('button[title="Clear chat history"]', { timeout: 10000 })
    await page.locator('button[title="Clear chat history"]').click()
    await page.waitForSelector('[data-testid="food-suggestion"]', { timeout: 15000 })
    check('Discovery welcome renders', true)

    // Tap first food suggestion card -> opens Module 02 RestaurantResults
    const card = page.locator('[data-testid="food-suggestion"]').first()
    const t0 = Date.now()
    await card.click()
    await page.waitForSelector('[data-testid="restaurant-results"]', { timeout: 15000 })
    const renderMs = Date.now() - t0
    const initialCards = await page.locator('[data-testid="restaurant-result-card"]').count()
    check('Food card opens structured restaurant results', initialCards >= 1 && initialCards <= 4, `${initialCards} shown (${renderMs}ms)`)

    // Sort by cheapest
    await page.locator('[data-testid="sort-cheapest"]').click()
    await page.waitForTimeout(400)
    const cheapActive = await page.locator('[data-testid="sort-cheapest"]').getAttribute('aria-selected')
    check('Sort cheapest updates active tab', cheapActive === 'true')

    // Compare first two options
    const cmpBtns = page.locator('[data-testid="compare-toggle-btn"]')
    if ((await cmpBtns.count()) >= 2) {
      await cmpBtns.nth(0).click()
      await cmpBtns.nth(1).click()
      await page.locator('[data-testid="compare-now-btn"]').click()
      await page.waitForSelector('[data-testid="restaurant-comparison"]', { timeout: 10000 })
      check('Comparison card renders', true)
    }

    // View inline menu preview
    await page.locator('[data-testid="view-menu-btn"]').first().click()
    await page.waitForSelector('[data-testid="inline-menu-preview"]', { timeout: 10000 })
    check('Inline safe menu preview renders', true)

    // Responsive 4-viewport check & screenshots
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.waitForTimeout(300)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      check(`No horizontal overflow at ${vp.name}px`, !overflow)
      await page.screenshot({ path: path.join(OUT, `m02_${vp.name}.png`), fullPage: false })
    }

    // Check broken food images
    const brokenImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).filter((img) => img.complete && img.naturalWidth === 0).map((i) => i.src),
    )
    check('Zero broken images', brokenImgs.length === 0, brokenImgs.join(', '))

    // Conversational sort/filter via chat input
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.fill('input[placeholder*="Ask Genie"]', 'compare the first and second')
    await page.keyboard.press('Enter')
    await page.waitForSelector('[data-testid="restaurant-comparison"]', { timeout: 10000 })
    const cmpCount = await page.locator('[data-testid="restaurant-comparison"]').count()
    check('Conversational compare emits comparison card', cmpCount >= 1)
    await page.locator('[data-testid="restaurant-comparison"]').last().scrollIntoViewIfNeeded()
    await page.waitForTimeout(200)
    await page.screenshot({ path: path.join(OUT, 'm02_comparison_1366.png'), fullPage: false })

    check('Zero console errors', consoleErrors.length === 0, consoleErrors.join(' | '))
    check('Zero failed requests', failedReqs.length === 0, failedReqs.join(' | '))

    fs.writeFileSync(path.join(__dirname, '..', 'evidence', 'e2e_summary.json'), JSON.stringify({ failures, results }, null, 2))
  } finally {
    await browser.close()
  }
  if (failures > 0) process.exit(1)
}

run().catch((e) => { console.error(e); process.exit(1) })
