// Browser automation audit of the Genie web app (Playwright + installed Microsoft Edge).
// Usage (PowerShell):
//   $env:PW_DIR="$env:TEMP\pwaudit"; node audit/tests/frontend_e2e.cjs http://127.0.0.1:5173 audit/screenshots/baseline audit/results/frontend_baseline.json
const path = require('path')
const fs = require('fs')
const { chromium } = require(path.join(process.env.PW_DIR, 'node_modules', 'playwright'))

const [, , url = 'http://127.0.0.1:5173', shotDir = 'audit/screenshots/baseline', outFile = 'audit/results/frontend.json'] = process.argv
fs.mkdirSync(shotDir, { recursive: true })
const checks = []
const rec = (name, pass, detail = '') => {
  checks.push({ check: name, pass: !!pass, detail: String(detail).slice(0, 300) })
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name} :: ${String(detail).slice(0, 160)}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const consoleErrors = []
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('response', (r) => r.status() >= 400 && consoleErrors.push(`HTTP ${r.status()} ${r.url()}`))

  try {
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.screenshot({ path: `${shotDir}/01_auth.png` })
    rec('auth_screen_renders', await page.getByText('Create Account').isVisible())

    // Signup
    await page.getByRole('button', { name: 'Create Account' }).click()
    const email = `fe_audit_${Date.now()}@example.com`
    await page.getByPlaceholder('Varshith Reddy').fill('FE Audit')
    await page.getByPlaceholder('you@example.com').fill(email)
    await page.getByPlaceholder('Min 6 characters').fill('AuditPass123')
    await page.locator('select').nth(0).selectOption('Bengaluru')
    await page.locator('select').nth(1).selectOption('veg')
    await page.locator('input[type=number]').fill('3000')
    await page.getByRole('button', { name: 'peanut', exact: true }).click()
    await page.getByRole('button', { name: 'Create Safe Account' }).click()
    await page.waitForSelector('text=What are you craving today', { timeout: 15000 })
    // Reproduce the history-load race: send immediately after the home screen appears (no settle delay).
    await page.screenshot({ path: `${shotDir}/02_home.png` })
    rec('signup_and_home', true, email)
    rec('diet_badge_visible', await page.getByText('no peanut').isVisible())

    // Chat -> preview card + tool trace
    const input = page.getByPlaceholder(/Ask Genie/)
    await input.fill('a dessert under 200')
    await input.press('Enter')
    await page.waitForSelector('text=Confirmation Required', { timeout: 60000 })
    await sleep(500)
    await page.screenshot({ path: `${shotDir}/03_preview.png` })
    rec('chat_preview_card', true)
    const traceText = await page.locator('main').innerText()
    rec('tool_trace_visible', /\d+ MCP tool calls?/.test(traceText), traceText.match(/\d+ MCP tool calls?/)?.[0])
    await page.getByText(/\d+ MCP tool calls?/).first().click()
    await sleep(300)
    const expanded = await page.locator('main').innerText()
    rec('tool_trace_expands_with_names', /search_restaurants|preview_order/.test(expanded), expanded.match(/(search_restaurants|add_to_cart|preview_order)/g)?.join(','))
    await page.screenshot({ path: `${shotDir}/03b_trace_expanded.png` })

    // Place via preview card button (REST path)
    await page.getByRole('button', { name: 'Yes, Place Order' }).first().click()
    await page.waitForSelector('text=Confirmed! Order', { timeout: 20000 })
    await sleep(300)
    const orderId = ((await page.locator('main').innerText()).match(/Confirmed! Order (ORD-[A-Z0-9]+)/) || [])[1]
    rec('order_placed_via_card', !!orderId, orderId)
    await sleep(13000) // server ORDER_SIM_INTERVAL_SECONDS=2 -> 4 steps = 8s
    await page.screenshot({ path: `${shotDir}/04_orders_after_13s.png` })
    const panel = await page.locator('body').innerText()
    rec('live_tracking_reaches_delivered', /Live Update[^\n]*DELIVERED/i.test(panel), (panel.match(/Status is now [A-Z _]+/g) || []).join(' | ') || 'no live updates')

    // High-value flow: one click must NOT place the order
    await input.fill('order 10 paneer dishes for the office')
    await input.press('Enter')
    await page.waitForSelector('text=Confirm High-Value Order', { timeout: 60000 })
    await page.screenshot({ path: `${shotDir}/05_high_value_preview.png` })
    const before = (await page.locator('text=Confirmed! Order').count())
    await page.getByRole('button', { name: 'Confirm High-Value Order' }).last().click()
    await sleep(2500)
    const after = (await page.locator('text=Confirmed! Order').count())
    await page.screenshot({ path: `${shotDir}/06_high_value_after_one_click.png` })
    rec('high_value_requires_second_click', after === before, `orders confirmed before=${before} after=${after}`)
    const second = page.getByRole('button', { name: /Yes, Place ₹\d+ Order/ })
    if (await second.count()) {
      await second.last().click()
      await page.waitForFunction((n) => document.body.innerText.split('Confirmed! Order').length - 1 > n, before, { timeout: 15000 }).catch(() => {})
      const final = await page.locator('text=Confirmed! Order').count()
      await page.screenshot({ path: `${shotDir}/06b_high_value_after_second_click.png` })
      rec('high_value_second_click_places_order', final === before + 1, `orders confirmed after second click=${final}`)
    } else {
      rec('high_value_second_click_places_order', false, 'no second confirmation button rendered')
    }

    // Profile modal
    await page.getByText('no peanut').click()
    await sleep(500)
    await page.screenshot({ path: `${shotDir}/07_profile_modal.png` })
    rec('profile_modal_has_address_diet_budget', (await page.getByText('Delivery Address', { exact: true }).isVisible()) && (await page.getByText('Default Budget (₹)', { exact: true }).isVisible()))
    await page.keyboard.press('Escape')
    await page.locator('form').getByRole('button', { name: 'Cancel', exact: true }).click({ timeout: 5000 }).catch(() => {})
    await sleep(300)

    // MCP modal
    await page.getByRole('button', { name: /MCP Connect/ }).click()
    await sleep(500)
    await page.screenshot({ path: `${shotDir}/08_mcp_modal.png` })
    rec('mcp_modal_opens', /mcp/i.test(await page.locator('body').innerText()))
  } catch (e) {
    rec('unexpected_error', false, e.message)
    await page.screenshot({ path: `${shotDir}/99_error.png` }).catch(() => {})
  }
  rec('no_console_errors', consoleErrors.length === 0, consoleErrors.join(' || '))
  await browser.close()
  fs.writeFileSync(outFile, JSON.stringify({ url, checks, consoleErrors }, null, 2))
  console.log(`FRONTEND: ${checks.filter((c) => c.pass).length}/${checks.length} passed`)
})()
