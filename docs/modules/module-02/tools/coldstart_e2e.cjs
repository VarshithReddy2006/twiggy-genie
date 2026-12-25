const path = require('path')
const { chromium } = require(path.join(process.env.TEMP, 'pwaudit', 'node_modules', 'playwright'))

const FRONTEND = process.env.FRONTEND || 'http://localhost:5173'

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  let failures = 0
  const check = (name, ok, d = '') => {
    if (!ok) failures++
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d ? ` — ${d}` : ''}`)
  }
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    let healthMode = '502'
    await page.route('**/health', async (route) => {
      if (healthMode === '502') {
        await route.fulfill({ status: 502, contentType: 'text/html', body: '<html>waking</html>' })
      } else {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'ok' }) })
      }
    })
    await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid="server-status-waking"]', { timeout: 15000 })
    check('502 shows waking status banner', true)

    healthMode = 'ok'
    await page.click('[data-testid="server-retry-btn"]')
    await page.waitForTimeout(500)
    const wakingGone = (await page.locator('[data-testid="server-status-waking"]').count()) === 0
    check('Manual Retry clears waking banner on 200', wakingGone)

    await page.route('**/api/auth/login', async (route) => {
      await route.fulfill({ status: 503, contentType: 'text/plain', body: 'Service Unavailable' })
    })
    await page.fill('input[type="email"]', 'x@example.com')
    await page.fill('input[type="password"]', 'secret123')
    await page.click('button[type="submit"]')
    await page.waitForSelector('[data-testid="auth-error"]', { timeout: 8000 })
    const k1 = await page.getAttribute('[data-testid="auth-error"]', 'data-error-kind')
    const t1 = await page.innerText('[data-testid="auth-error"]')
    check('503 login distinguished as connection error (no CORS/Failed to fetch)', k1 === 'connection' && !/failed to fetch|cors/i.test(t1), t1.replace(/\n/g, ' '))

    await page.unroute('**/api/auth/login')
    await page.route('**/api/auth/login', async (route) => {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: 'Invalid email or password' }) })
    })
    await page.click('button[type="submit"]')
    await page.waitForTimeout(500)
    const k2 = await page.getAttribute('[data-testid="auth-error"]', 'data-error-kind')
    const t2 = await page.innerText('[data-testid="auth-error"]')
    check('401 login distinguished as invalid credentials', k2 === 'auth' && /invalid/i.test(t2), t2.replace(/\n/g, ' '))
  } finally {
    await browser.close()
  }
  if (failures > 0) process.exit(1)
})().catch((e) => { console.error(e); process.exit(1) })
