const fs = require('fs')
const path = require('path')
const { chromium } = require(path.join(process.env.TEMP, 'pwaudit', 'node_modules', 'playwright'))

const URL = process.env.LANDING_URL || 'http://localhost:4173'
const OUT = path.join(__dirname, '..', 'screenshots')
fs.mkdirSync(OUT, { recursive: true })

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const results = []
  let failures = 0
  const check = (name, ok, detail = '') => {
    results.push({ name, pass: Boolean(ok), detail })
    if (!ok) failures++
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
  }

  try {
    // 1. Desktop 1440x900 full walkthrough + section captures (with NO backend running!)
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    // Only fail console errors occurring on the public landing page itself (before /login backend probe)
    const landingErrors = []
    page.on('console', (m) => { if (m.type() === 'error' && !page.url().includes('/login')) landingErrors.push(m.text()) })

    await page.goto(URL, { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-testid="hero-section"]', { timeout: 10000 })
    await page.waitForTimeout(1600) // let opening timeline settle
    check('Landing loads without auth or backend', true)

    await page.screenshot({ path: path.join(OUT, '01_hero_1440.png'), fullPage: false })

    // Carousel dish switch
    await page.click('[data-testid="hero-thumb-masala-dosa"]')
    await page.waitForTimeout(950)
    const dishName = await page.innerText('[data-testid="hero-dish-name"]')
    check('Hero carousel switches to Masala Dosa', /masala dosa/i.test(dishName), dishName)
    await page.screenshot({ path: path.join(OUT, '01b_hero_dosa_1440.png'), fullPage: false })

    await page.click('[data-testid="hero-thumb-paneer-butter-masala"]')
    await page.waitForTimeout(950)
    await page.screenshot({ path: path.join(OUT, '01c_hero_paneer_1440.png'), fullPage: false })

    // Scene 02 — Food Discovery & Meal Tabs
    await page.locator('#explore').scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    await page.screenshot({ path: path.join(OUT, '02_discovery_1440.png'), fullPage: false })
    await page.click('[data-testid="meal-tab-evening"]')
    await page.waitForTimeout(550)
    const chaatVisible = (await page.locator('[data-testid="landing-food-chaat"]').count()) > 0
    check('Meal tab switches to Evening snacks', chaatVisible)

    // Scene 03 — Meet Genie Demo
    await page.locator('#meet-genie').scrollIntoViewIfNeeded()
    await page.waitForTimeout(700)
    await page.click('[data-testid="demo-mood-filling"]')
    await page.waitForTimeout(600)
    await page.screenshot({ path: path.join(OUT, '03_meet_genie_1440.png'), fullPage: false })

    // Scene 04 — Personalisation
    await page.locator('#features').scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    await page.click('[data-testid="pers-callout-allergen"]')
    await page.waitForTimeout(300)
    const persTxt = await page.innerText('[data-testid="pers-detail"]')
    check('Personalisation allergen callout updates detail', /peanut/i.test(persTxt))
    await page.screenshot({ path: path.join(OUT, '04_personalisation_1440.png'), fullPage: false })

    // Scene 05 — Delivery Journey
    await page.locator('#how-it-works').scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    await page.screenshot({ path: path.join(OUT, '05_delivery_journey_1440.png'), fullPage: false })

    // Scene 06 — Order Your Way (Voice + Group)
    await page.locator('#order-your-way').scrollIntoViewIfNeeded()
    await page.waitForTimeout(700)
    await page.screenshot({ path: path.join(OUT, '06_voice_1440.png'), fullPage: false })
    await page.click('[data-testid="voice-lang-english"]')
    await page.waitForTimeout(200)
    await page.locator('[data-testid="landing-group-cta"]').scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    await page.screenshot({ path: path.join(OUT, '06b_group_1440.png'), fullPage: false })

    // Scene 07 — Final CTA + Footer
    await page.locator('[data-testid="landing-final-cta"]').scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    await page.screenshot({ path: path.join(OUT, '07_final_cta_footer_1440.png'), fullPage: false })
    await page.locator('footer').scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(OUT, '08_footer_1440.png'), fullPage: false })

    // Full page scroll capture at 1366
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(OUT, 'fullpage_1366.png'), fullPage: true })

    // Image & overflow checks across 360 / 390 / 430 / 768 / 1024 / 1366 / 1440 / 1920
    const broken = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src),
    )
    check('Zero broken images', broken.length === 0, broken.join(', '))

    for (const vw of [360, 390, 430, 768, 1024, 1366, 1440, 1920]) {
      await page.setViewportSize({ width: vw, height: vw < 768 ? 844 : 900 })
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(220)
      const over = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
      check(`No horizontal overflow at ${vw}px`, !over)
      if (vw === 390) await page.screenshot({ path: path.join(OUT, 'mobile_hero_390.png'), fullPage: false })
      if (vw === 768) await page.screenshot({ path: path.join(OUT, 'tablet_hero_768.png'), fullPage: false })
      if (vw === 1920) await page.screenshot({ path: path.join(OUT, 'desktop_hero_1920.png'), fullPage: false })
    }

    // Mobile Discovery screenshot
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('#explore').scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
    await page.screenshot({ path: path.join(OUT, 'mobile_discovery_390.png'), fullPage: false })

    // Test pending intent routing: clicking food stores intent and navigates to /login
    await page.click('[data-testid="landing-food-dosa"]').catch(() => page.click('[data-testid="landing-food-chaat"]'))
    await page.waitForTimeout(400)
    const onLogin = page.url().includes('/login')
    const savedIntent = await page.evaluate(() => sessionStorage.getItem('twiggy_pending_discovery_intent'))
    check('Food selection saves pending intent and routes to /login', onLogin && Boolean(savedIntent), `${page.url()} | ${savedIntent}`)

    // Reduced motion smoke test
    const rmCtx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
    const rmPage = await rmCtx.newPage()
    await rmPage.goto(URL, { waitUntil: 'networkidle' })
    const rmHeroVisible = await rmPage.locator('[data-testid="hero-section"] h1').isVisible()
    check('Reduced motion renders hero immediately', rmHeroVisible)
    await rmCtx.close()

    check('Zero landing console errors', landingErrors.length === 0, landingErrors.join(' | '))

    fs.writeFileSync(path.join(__dirname, '..', 'evidence_qa.json'), JSON.stringify({ failures, results }, null, 2))
  } finally {
    await browser.close()
  }
  if (failures > 0) process.exit(1)
})().catch((e) => { console.error(e); process.exit(1) })
