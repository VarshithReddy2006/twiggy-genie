import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import {
  formatAllergenSummary,
  formatDeliveryLabel,
  isRawJsonPayloadLine,
  parseChatMarkdownBlocks,
  resolveChatCardVisibility,
  stripInternalIds,
} from '../src/utils/chatPresentation.ts'

// Bundle React components cleanly with the repo's existing esbuild (zero new deps)
const frontendRoot = path.resolve(import.meta.dirname, '..')
const tmpDir = path.join(frontendRoot, 'node_modules', '.cache', 'chat-presentation-test')
mkdirSync(tmpDir, { recursive: true })
const esbuildBin = path.join(frontendRoot, 'node_modules', '.bin', 'esbuild')
const entryPath = path.join(tmpDir, 'entry.ts')
const bundlePath = path.join(tmpDir, 'bundle.mjs')
writeFileSync(
  entryPath,
  [
    "import React from 'react'",
    "import { renderToStaticMarkup } from 'react-dom/server'",
    "import ChatMarkdown from '../../../src/components/ChatMarkdown'",
    "import MealComboCard from '../../../src/components/MealComboCard'",
    "import CartSummaryCard from '../../../src/components/CartSummaryCard'",
    'export const renderMarkdown = (text) => renderToStaticMarkup(React.createElement(ChatMarkdown, { text }))',
    'export const renderMealCombo = (combo) => renderToStaticMarkup(React.createElement(MealComboCard, { combo }))',
    'export const renderCartSummary = (summary) => renderToStaticMarkup(React.createElement(CartSummaryCard, { summary }))',
  ].join('\n'),
)
if (existsSync(esbuildBin)) {
  execFileSync(esbuildBin, [
    entryPath,
    '--bundle',
    '--format=esm',
    '--platform=node',
    '--packages=external',
    '--jsx=automatic',
    '--define:import.meta.env={}',
    `--outfile=${bundlePath}`,
  ])
}
const ui = existsSync(bundlePath) ? await import(pathToFileURL(bundlePath).href) : null

test('valid Markdown table parses into a structured table block and renders HTML <table>', () => {
  const md = [
    '### Comparison',
    '| Restaurant | Dish | Total |',
    '| :--- | :---: | ---: |',
    '| **Royal Co 19** | Schezwan Fried Rice | ₹263 |',
    '| Urban Junction 109 | Dabeli (Large) | ₹135 |',
  ].join('\n')
  const blocks = parseChatMarkdownBlocks(md)
  assert.equal(blocks.length, 2)
  assert.equal(blocks[0].type, 'heading')
  assert.equal(blocks[1].type, 'table')
  assert.deepEqual(blocks[1].headers, ['Restaurant', 'Dish', 'Total'])
  assert.equal(blocks[1].rows.length, 2)
  if (ui) {
    const html = ui.renderMarkdown(md)
    assert.match(html, /<table\b/)
    assert.match(html, /<th\b[^>]*>Restaurant<\/th>/)
    assert.match(html, /₹263/)
    assert.doesNotMatch(html, /###|---/)
  }
})

test('malformed Markdown table rows and orphan separators render safely without raw pipes', () => {
  const md = [
    '| Incomplete | | row',
    '| --- | --- |',
    '| Single | Column |',
  ].join('\n')
  const blocks = parseChatMarkdownBlocks(md)
  assert.ok(blocks.every((b) => b.type !== 'table'))
  if (ui) {
    const html = ui.renderMarkdown(md)
    assert.doesNotMatch(html, /\|---\|/)
    assert.doesNotMatch(html, /\| Incomplete/)
    assert.match(html, /Incomplete · row/)
  }
})

test('raw technical metadata (JSON objects, fenced JSON, dish/restaurant IDs) is sanitized', () => {
  const md = [
    'Options from **Royal Co 19** (R019): Schezwan Fried Rice (D0453) `D0453`.',
    '{"debug": true, "internal_id": "D0453"}',
    '```json',
    '{"cart": {"total": 263}}',
    '```',
  ].join('\n')
  assert.equal(isRawJsonPayloadLine('{"debug": true}'), true)
  assert.equal(isRawJsonPayloadLine('[{"id": "D0453"}]'), true)
  const stripped = stripInternalIds('Schezwan Fried Rice (D0453) from Royal Co 19 (R019)')
  assert.equal(stripped, 'Schezwan Fried Rice from Royal Co 19')
  if (ui) {
    const html = ui.renderMarkdown(md)
    assert.doesNotMatch(html, /R019|D0453|"debug"|"internal_id"|```/)
    assert.match(html, /Royal Co 19/)
    assert.match(html, /Schezwan Fried Rice/)
  }
})

test('legitimate customer-facing text (pipes, ORD IDs, prices, braces, simple brackets) is preserved', () => {
  const md = [
    'Order ORD-ABC1234 confirmed — ₹263 total.',
    'Note: Paneer | Spicy (ask for {extra chutney} and [10] napkins).',
    'Price range ₹150 - ₹300.',
  ].join('\n')
  assert.equal(isRawJsonPayloadLine('{extra chutney}'), false)
  assert.equal(isRawJsonPayloadLine('[10]'), false)
  assert.equal(isRawJsonPayloadLine('[veg]'), false)
  assert.equal(stripInternalIds('Order ORD-ABC1234 costs ₹263'), 'Order ORD-ABC1234 costs ₹263')
  if (ui) {
    const html = ui.renderMarkdown(md)
    assert.match(html, /ORD-ABC1234/)
    assert.match(html, /₹263/)
    assert.match(html, /Paneer \| Spicy/)
    assert.match(html, /\{extra chutney\}/)
    assert.match(html, /\[10\]/)
    assert.match(html, /₹150 - ₹300/)
  }
})

test('allergen summary never guarantees allergen-free when empty or missing', () => {
  assert.equal(formatAllergenSummary(['dairy', 'soy']), 'Allergens: dairy, soy')
  assert.match(formatAllergenSummary([]), /not listed.*confirm with restaurant/i)
  assert.match(formatAllergenSummary(null), /not listed.*confirm with restaurant/i)
  assert.doesNotMatch(formatAllergenSummary([]), /allergen[- ]free|safe for all/i)
})

test('MealComboCard displays verified pricing, remaining budget, allergen note, and serving disclaimer', () => {
  if (!ui) return
  const html = ui.renderMealCombo({
    restaurant_name: 'Chaat House 49',
    items: [
      { dish_name: 'Jeera Rice (Large)', quantity: 1, unit_price: 184, veg_type: 'veg', allergens: [] },
      { dish_name: 'Jeera Rice', quantity: 1, unit_price: 184, veg_type: 'veg', allergens: ['dairy'] },
    ],
    subtotal: 368,
    delivery_fee: 35,
    total: 403,
    budget: 500,
    remaining_budget: 97,
    serving_note: 'Serving sizes are not listed in the catalogue. Your cart has not been changed.',
  })
  assert.match(html, /Chaat House 49/)
  assert.match(html, /₹368/)
  assert.match(html, /₹35/)
  assert.match(html, /₹403/)
  assert.match(html, /₹97/)
  assert.match(html, /Allergens: dairy/)
  assert.match(html, /Allergens not listed in catalogue/)
  assert.match(html, /Serving sizes are not listed/)
})

test('CartSummaryCard and free delivery label render accurately', () => {
  assert.deepEqual(formatDeliveryLabel(0, 684), { label: 'Free delivery', isFree: true })
  assert.deepEqual(formatDeliveryLabel(35, 228), { label: '₹35', isFree: false })
  assert.deepEqual(formatDeliveryLabel(0, 0), { label: '₹0', isFree: false })
  if (!ui) return
  const html = ui.renderCartSummary({
    status: 'updated',
    restaurant_name: 'Royal Co 19',
    items: [{ name: 'Schezwan Fried Rice', quantity: 3, unit_price: 228, line_total: 684 }],
    subtotal: 684,
    delivery_fee: 0,
    total: 684,
  })
  assert.match(html, /Quantity updated/)
  assert.match(html, /3 ×/)
  assert.match(html, /Schezwan Fried Rice/)
  assert.match(html, /Free delivery/)
  assert.match(html, /₹684/)
})

test('duplicate summary card prevention and failed mutations suppress success cards', () => {
  // Mutation with OrderPreviewCard -> compact status badge only, NO duplicate CartSummaryCard
  const withPreview = resolveChatCardVisibility({
    cartSummary: { status: 'updated', restaurant_name: 'Royal Co 19' },
    preview: { confirmation_id: 'cnf-1' },
  })
  assert.equal(withPreview.showCartSummaryCard, false)
  assert.equal(withPreview.showCompactMutationBadge, true)
  assert.equal(withPreview.mutationStatusLabel, 'Quantity updated')

  // Cart snapshot without preview -> full CartSummaryCard
  const snapshotOnly = resolveChatCardVisibility({
    cartSummary: { status: 'snapshot', restaurant_name: 'Royal Co 19' },
    preview: null,
  })
  assert.equal(snapshotOnly.showCartSummaryCard, true)
  assert.equal(snapshotOnly.showCompactMutationBadge, false)

  // Failed request (network/provider retry) -> NO success cards at all
  const retryFail = resolveChatCardVisibility({
    retryPrompt: 'Add biryani',
    cartSummary: { status: 'added', restaurant_name: 'Royal Co 19' },
    mealCombo: { restaurant_name: 'Chaat House 49' },
  })
  assert.equal(retryFail.showCartSummaryCard, false)
  assert.equal(retryFail.showCompactMutationBadge, false)
  assert.equal(retryFail.showMealCombo, false)

  // Blocked cart mutation -> NO success cards at all
  const blockedMutation = resolveChatCardVisibility({
    hasFailedMutation: true,
    cartSummary: { status: 'added', restaurant_name: 'Royal Co 19' },
  })
  assert.equal(blockedMutation.showCartSummaryCard, false)
  assert.equal(blockedMutation.showCompactMutationBadge, false)
})
