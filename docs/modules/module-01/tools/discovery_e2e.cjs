// Module 01 E2E verification + 4-viewport screenshots + broken-image fallback test.
// Usage: PW_DIR=%TEMP%\pwaudit node docs/modules/module-01/tools/discovery_e2e.cjs <frontend_url> <out_dir> [mode=discovery|legacy]
const fs = require('fs')
const path = require('path')
const { chromium } = require(path.join(process.env.PW_DIR, 'node_modules', 'playwright'))

async function hasHorizontalOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
}

async function main() {
  const [, , url, outDir, mode = 'discovery'] = process.argv
  if (!url || !outDir) {
    console.error('Usage: node discovery_e2e.cjs <url> <out_dir> [discovery|legacy]')
    process.exit(2)
  }
  fs.mkdirSync(outDir, { recursive: true })

  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const page = await context.newPage()

  const consoleErrors = []
  const failedRequests = []
  let expectBrokenImg = false
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const txt = m.text()
      if (expectBrokenImg && txt.includes('404')) return
      consoleErrors.push(txt)
    }
  })
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`))
  page.on('response', (r) => {
    // Allow intentional 404 from the broken-image test only when flagged
    if (r.status() >= 400 && !r.url().includes('broken-test-photo')) {
      failedRequests.push(`${r.status()} ${r.url()}`)
    }
  })

  const checks = []
  const record = (name, pass, detail = '') => {
    checks.push({ check: name, pass: Boolean(pass), detail: String(detail) })
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
  }

  try {
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Create Account' }).click()
    await page.getByPlaceholder('Varshith Reddy').fill('Varshith Reddy')
    await page.getByPlaceholder('you@example.com').fill(`m01_${mode}_${Date.now()}@example.com`)
    await page.getByPlaceholder('Min 6 characters').fill('ModulePass123')
    await page.locator('select').nth(0).selectOption('Hyderabad')
    await page.getByRole('button', { name: 'Create Safe Account' }).click()

    if (mode === 'legacy') {
      await page.waitForSelector('[data-testid=genie-welcome][data-variant=legacy]', { timeout: 15000 })
      const text = await page.getByTestId('genie-welcome').innerText()
      record('legacy_welcome_renders', text.includes('What are you craving today, Varshith?'), text.slice(0, 80))
      record('legacy_no_discovery_strip', (await page.getByTestId('food-suggestion-strip').count()) === 0)
      await page.screenshot({ path: path.join(outDir, 'discovery_legacy_1366.png'), fullPage: false })
      record('legacy_no_console_errors', consoleErrors.length === 0, consoleErrors.join('; '))
      record('legacy_no_failed_requests', failedRequests.length === 0, failedRequests.join('; '))
      fs.writeFileSync(path.join(outDir, 'legacy_results.json'), JSON.stringify({ checks, consoleErrors, failedRequests }, null, 2))
      return
    }

    await page.waitForSelector('[data-testid=genie-welcome][data-variant=discovery]', { timeout: 20000 })
    await page.waitForSelector('[data-testid=food-suggestion]', { timeout: 20000 })
    await page.waitForTimeout(500)

    const greeting = await page.locator('#genie-greeting').innerText()
    record('personalized_greeting_has_name', greeting.includes('Varshith'), greeting)

    const ctxText = await page.getByTestId('discovery-context').innerText()
    record('context_shows_city_and_time', ctxText.includes('Hyderabad') && /\d{2}:\d{2}/.test(ctxText), ctxText.replace(/\s+/g, ' '))

    const cards = page.getByTestId('food-suggestion')
    const cardCount = await cards.count()
    record('suggestions_count_4_to_5', cardCount >= 4 && cardCount <= 5, `count=${cardCount}`)

    // Wait for local WebP food photos to finish loading and verify every card renders a real photograph
    await page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll('[data-testid=food-image] img')]
      return imgs.length >= 4 && imgs.every((im) => im.complete && im.naturalWidth >= 500)
    }, { timeout: 15000 })
    const photoStats = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll('[data-testid=food-image]')]
      return tiles.map((t) => {
        const im = t.querySelector('img')
        return { type: t.getAttribute('data-image-type'), src: im?.getAttribute('src'), w: im?.naturalWidth || 0, h: im?.naturalHeight || 0 }
      })
    })
    record(
      'real_food_photos_loaded',
      photoStats.length >= 4 && photoStats.every((p) => p.type !== 'placeholder' && p.src && p.src.startsWith('/food/') && p.w >= 500),
      JSON.stringify(photoStats.map((p) => `${p.src}(${p.w}x${p.h})`)),
    )

    const firstCardPrice = await page.getByTestId('suggestion-price').first().innerText()
    const firstCardEta = await page.getByTestId('suggestion-eta').first().innerText()
    const firstCardTotal = await page.getByTestId('suggestion-total').first().innerText()
    record('price_and_eta_rendered', /^₹\d+/.test(firstCardPrice) && /min/.test(firstCardEta) && /₹\d+/.test(firstCardTotal), `${firstCardPrice} | ${firstCardEta} | ${firstCardTotal}`)

    // Capture all 4 required viewports and verify zero horizontal page overflow AND composer/header fit inside viewport
    for (const [w, h, label] of [
      [1366, 900, '1366'],
      [1920, 1080, '1920'],
      [768, 1024, '768'],
      [390, 844, '390'],
    ]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(350)
      const layout = await page.evaluate(() => {
        const vw = window.innerWidth
        const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        const sendBtn = document.querySelector('form button[type="submit"]')
        const sendRight = sendBtn ? sendBtn.getBoundingClientRect().right : 0
        const main = document.querySelector('main')
        const mainRight = main ? main.getBoundingClientRect().right : 0
        return { vw, docOverflow, sendRight: Math.round(sendRight), mainRight: Math.round(mainRight) }
      })
      const fits = !layout.docOverflow && layout.sendRight <= layout.vw + 1 && layout.mainRight <= layout.vw + 1
      record(`no_overflow_${label}px`, fits, JSON.stringify(layout))
      await page.screenshot({ path: path.join(outDir, `discovery_${label}.png`), fullPage: false })
    }

    // Back to laptop size for interactive checks
    await page.setViewportSize({ width: 1366, height: 900 })
    await page.waitForTimeout(250)

    // Accessible Image Credits modal verification
    await page.getByTestId('open-image-credits').click()
    await page.waitForSelector('[data-testid=image-credits-modal]', { timeout: 10000 })
    await page.waitForTimeout(500)
    const creditsText = await page.getByTestId('image-credits-modal').innerText()
    record('image_credits_modal_shows_licenses', creditsText.includes('CC BY') || creditsText.includes('CC0'), `len=${creditsText.length}`)
    await page.screenshot({ path: path.join(outDir, 'discovery_credits_1366.png'), fullPage: false })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    record('image_credits_modal_closes_on_escape', (await page.getByTestId('image-credits-modal').count()) === 0)

    // Hinglish greeting toggle
    await page.getByRole('button', { name: 'Hinglish', exact: true }).click()
    await page.waitForTimeout(600)
    await page.waitForSelector('[data-testid=food-suggestion]', { timeout: 10000 })
    await page.screenshot({ path: path.join(outDir, 'discovery_hinglish_1366.png'), fullPage: false })
    await page.getByRole('button', { name: 'EN', exact: true }).click()
    await page.waitForTimeout(500)

    // Quick actions
    const qa = page.getByTestId('discovery-quick-actions')
    const qaText = await qa.innerText()
    record('quick_actions_no_usual_when_new', !qaText.includes('My usual'), qaText.replace(/\s+/g, ' | '))

    await qa.locator('button[data-action=spicy]').click()
    await page.waitForTimeout(600)
    const spicyCount = await page.getByTestId('food-suggestion').count()
    const spicyEmpty = await page.getByTestId('discovery-empty').count()
    record('quick_action_spicy', spicyCount > 0 || spicyEmpty > 0, `cards=${spicyCount} empty=${spicyEmpty}`)

    await qa.locator('button[data-action=budget]').click()
    await page.waitForTimeout(600)
    const budgetCount = await page.getByTestId('food-suggestion').count()
    const budgetEmpty = await page.getByTestId('discovery-empty').count()
    record('quick_action_budget_150', budgetCount > 0 || budgetEmpty > 0, `cards=${budgetCount} empty=${budgetEmpty}`)

    await qa.locator('button[data-action=quick]').click()
    await page.waitForTimeout(600)
    const quickCount = await page.getByTestId('food-suggestion').count()
    record('quick_action_quick', quickCount >= 1, `cards=${quickCount}`)
    await page.screenshot({ path: path.join(outDir, 'discovery_quick_1366.png'), fullPage: false })

    await qa.locator('button[data-action=surprise]').click()
    await page.waitForTimeout(600)
    const surpriseCount = await page.getByTestId('food-suggestion').count()
    record('quick_action_surprise_single_pick', surpriseCount === 1, `cards=${surpriseCount}`)

    // Reset back to default suggestions (click active=surprise again? No, surprise stays; reload home via empty toggle)
    await qa.locator('button[data-action=explore_more]').click()
    await page.waitForTimeout(600)
    const moreCount = await page.getByTestId('food-suggestion').count()
    record('quick_action_explore_more', moreCount >= 1, `cards=${moreCount}`)

    // Click a food card -> explore flow (must NOT add to cart)
    await page.getByTestId('food-suggestion').first().click()
    await page.waitForSelector('[data-testid=explore-options]', { timeout: 15000 })
    await page.waitForTimeout(400)
    const cartText = await page.getByRole('button', { name: /Cart \(/i }).first().innerText().catch(() => '')
    const traceVisible = await page.getByText(/search_restaurants|1 MCP tool call|1 tool call/i).count()
    record('explore_card_renders_options', (await page.getByTestId('explore-add').count()) >= 1, `cart=${cartText}`)
    record('explore_does_not_auto_add_cart', !cartText || cartText.includes('(0)'), cartText)
    record('explore_has_tool_trace', traceVisible > 0, `traceMatches=${traceVisible}`)
    await page.screenshot({ path: path.join(outDir, 'discovery_explore_1366.png'), fullPage: false })

    // Re-open discovery during active conversation using Compass button (must NOT wipe chat!)
    const beforeMsgs = await page.getByTestId('explore-options').count()
    await page.getByTestId('discover-toggle').click()
    await page.waitForSelector('[data-testid=genie-welcome][data-variant=discovery]', { timeout: 10000 })
    const afterMsgs = await page.getByTestId('explore-options').count()
    record('discover_toggle_preserves_chat', beforeMsgs === 1 && afterMsgs === 1)
    await page.getByRole('button', { name: 'Close suggestions' }).click()

    // Explicit Add button on ExploreOptionsCard uses guarded POST /api/cart/items
    await page.getByTestId('explore-add').first().click()
    await page.waitForTimeout(800)
    const cartAfterAdd = await page.getByRole('button', { name: /Cart \(/i }).first().innerText().catch(() => '')
    record('explore_explicit_add_updates_cart', cartAfterAdd.includes('(1)'), cartAfterAdd)

    // Broken image fallback test: mock /api/discovery/home to return an allowlisted Pexels URL that 404s
    expectBrokenImg = true
    await page.route('https://images.pexels.com/photos/999999/broken-test-photo.jpeg', (route) =>
      route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }),
    )
    await page.route('**/api/discovery/home**', async (route) => {
      const resp = await route.fetch()
      const json = await resp.json()
      if (json.suggestions && json.suggestions.length > 0) {
        json.suggestions[0].image = {
          image_type: 'representative',
          image_url: 'https://images.pexels.com/photos/999999/broken-test-photo.jpeg',
          srcset: [],
          image_alt: 'Broken test photo',
          provider: 'pexels',
          illustrative: true,
        }
      }
      await route.fulfill({ response: resp, json })
    })
    await page.getByTestId('discover-toggle').click()
    await page.waitForSelector('[data-testid=food-image]', { timeout: 10000 })
    await page.waitForTimeout(800)
    const imgType = await page.getByTestId('food-image').first().getAttribute('data-image-type')
    record('broken_image_falls_back_to_placeholder', imgType === 'placeholder', `data-image-type=${imgType}`)

    record('no_console_errors', consoleErrors.length === 0, consoleErrors.join('; '))
    record('no_unexpected_failed_requests', failedRequests.length === 0, failedRequests.join('; '))

    fs.writeFileSync(path.join(outDir, 'discovery_e2e_results.json'), JSON.stringify({ checks, consoleErrors, failedRequests }, null, 2))
    const failed = checks.filter((c) => !c.pass)
    console.log(`\nSummary: ${checks.length - failed.length}/${checks.length} passed`)
    if (failed.length) process.exitCode = 1
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
