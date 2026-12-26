import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SHOWCASE_CATALOG } from '../src/data/demoCatalog.ts'
import {
  buildResultFromPreferences,
  extractBudgetConstraint,
  parsePreviewPreferences,
  runPreviewQuery,
} from '../src/utils/geniePreviewEngine.ts'

function assertAllWithinBudget(res, expectedMax) {
  assert.equal(res.preferences.maxTotal, expectedMax, `expected maxTotal ${expectedMax}, got ${res.preferences.maxTotal}`)
  if (!res.preferences.forTwo && expectedMax !== undefined) {
    for (const d of res.results) {
      assert.ok(d.total <= expectedMax, `${d.name} total ₹${d.total} exceeds budget ₹${expectedMax}`)
    }
  }
}

test('REGRESSION: "Find vegetarian food under ₹20" enforces budget and returns honest empty result', () => {
  const res = runPreviewQuery('Find vegetarian food under ₹20')
  assert.equal(res.preferences.diet, 'veg')
  assert.equal(res.preferences.maxTotal, 20)
  assert.equal(res.isEmpty, true)
  assert.equal(res.results.length, 0)
  assert.match(res.reply, /under ₹20/i)
})

test('explicit budget expressions are all parsed accurately', () => {
  const cases = [
    ['Find vegetarian food under ₹20', 20],
    ['below Rs 50', 50],
    ['below Rs. 50', 50],
    ['less than 100 rupees', 100],
    ['₹300 maximum', 300],
    ['budget of 250', 250],
    ['under 300 including delivery', 300],
    ['₹0', 0],
  ]
  for (const [prompt, expected] of cases) {
    const parsed = extractBudgetConstraint(prompt)
    assert.equal(parsed.hasBudgetExpression, true, `${prompt} should detect budget`)
    assert.equal(parsed.error, undefined, `${prompt} should not error`)
    assert.equal(parsed.value, expected, `${prompt} should parse to ${expected}`)
    const res = runPreviewQuery(prompt)
    assertAllWithinBudget(res, expected)
  }
})

test('exact delivery-fee-inclusive boundary is enforced', () => {
  const sample = SHOWCASE_CATALOG[0] // Dabeli (Regular) or lowest item
  const exact = sample.total
  const exactRes = runPreviewQuery(`under ₹${exact}`, null, [], [sample])
  assert.equal(exactRes.isEmpty, false)
  assert.equal(exactRes.results.length, 1)
  assertAllWithinBudget(exactRes, exact)

  const oneBelow = runPreviewQuery(`under ₹${exact - 1}`, null, [], [sample])
  assert.equal(oneBelow.isEmpty, true)
  assert.equal(oneBelow.results.length, 0)
})

test('negative, malformed, and out-of-range budgets return explicit validation error', () => {
  const badPrompts = [
    'Find food under -₹100',
    'under ₹-50',
    'budget -200',
    'budget of abc',
    'under ₹999999',
  ]
  for (const prompt of badPrompts) {
    const res = runPreviewQuery(prompt)
    assert.equal(res.mode, 'validation-error', `${prompt} must return validation-error`)
    assert.ok(res.validationError && res.validationError.length > 0)
  }
})

test('₹0 budget returns honest empty result (no validation crash, no dishes)', () => {
  const res = runPreviewQuery('Show meals for ₹0')
  assert.equal(res.preferences.maxTotal, 0)
  assert.equal(res.isEmpty, true)
  assert.equal(res.results.length, 0)
})

test('spicy vegetarian under ₹300 strictly obeys diet, spice, and total incl. fee', () => {
  const res = runPreviewQuery('Find spicy vegetarian food under ₹300.')
  assert.equal(res.isEmpty, false)
  assert.ok(res.results.length > 0)
  assertAllWithinBudget(res, 300)
  for (const d of res.results) {
    assert.equal(d.vegType, 'veg')
    assert.ok(d.spiceLevel >= 3, `${d.name} spice ${d.spiceLevel} should be >= 3`)
  }
})

test('contextual follow-up "Which option arrives fastest?" preserves diet, budget, and allergens', () => {
  const turn1 = runPreviewQuery('Find spicy vegetarian food under ₹300 with no dairy')
  const turn2 = runPreviewQuery('Which option arrives fastest?', turn1.preferences, turn1.results)
  assert.equal(turn2.mode, 'follow-up')
  assert.equal(turn2.preferences.sortBy, 'fastest')
  assert.equal(turn2.preferences.diet, 'veg')
  assert.equal(turn2.preferences.maxTotal, 300)
  assert.deepEqual(turn2.preferences.excludeAllergens, ['dairy'])
  for (let i = 1; i < turn2.results.length; i++) {
    assert.ok(turn2.results[i].etaMinutes >= turn2.results[i - 1].etaMinutes)
  }
  assertAllWithinBudget(turn2, 300)
})

test('follow-up allergen constraint preserves existing budget and diet', () => {
  const turn1 = runPreviewQuery('Find vegetarian food under ₹300')
  const turn2 = runPreviewQuery('without peanut', turn1.preferences, turn1.results)
  assert.equal(turn2.mode, 'follow-up')
  assert.equal(turn2.preferences.diet, 'veg')
  assert.equal(turn2.preferences.maxTotal, 300)
  assert.deepEqual(turn2.preferences.excludeAllergens, ['peanut'])
  for (const d of turn2.results) {
    assert.ok(!d.allergens.includes('peanut'))
    assert.ok(d.total <= 300)
  }
})

test('fresh suggested search preserves safety-related allergen exclusions', () => {
  const turn1 = runPreviewQuery('Find vegetarian food under ₹300 with no dairy')
  const turn2 = runPreviewQuery('Show me Jain-friendly meals.', turn1.preferences, turn1.results, SHOWCASE_CATALOG, {
    forceMode: 'fresh',
  })
  assert.equal(turn2.mode, 'fresh')
  assert.equal(turn2.preferences.diet, 'jain')
  assert.equal(turn2.preferences.maxTotal, undefined)
  assert.deepEqual(turn2.preferences.excludeAllergens, ['dairy'])
  for (const d of turn2.results) {
    assert.equal(d.jainFriendly, true)
    assert.ok(!d.allergens.includes('dairy'))
  }
})

test('Jain-friendly prompt returns strictly jainFriendly === true dishes', () => {
  const res = runPreviewQuery('Show me Jain-friendly meals.')
  assert.equal(res.isEmpty, false)
  assert.ok(res.results.length > 0)
  for (const d of res.results) {
    assert.equal(d.jainFriendly, true, `${d.name} must be jainFriendly`)
  }
})

test('contextual follow-up "Find something cheaper." lowers ceiling below prior highest total', () => {
  const turn1 = runPreviewQuery('Find spicy vegetarian food under ₹300.')
  const prevMax = Math.max(...turn1.results.map((r) => r.total))
  const turn2 = runPreviewQuery('Find something cheaper.', turn1.preferences, turn1.results)
  assert.equal(turn2.mode, 'follow-up')
  assert.equal(turn2.preferences.sortBy, 'cheapest')
  assert.ok(turn2.preferences.maxTotal !== undefined && turn2.preferences.maxTotal < prevMax)
  assertAllWithinBudget(turn2, turn2.preferences.maxTotal)
})

test('meal for two calculates real delivery threshold accurately (₹0 >= ₹499 else ₹35)', () => {
  const res = runPreviewQuery('Suggest a meal for two.')
  assert.equal(res.isEmpty, false)
  assert.ok(res.pairSummary)
  const expectedFee = res.pairSummary.subtotal >= 499 ? 0 : 35
  assert.equal(res.pairSummary.deliveryFee, expectedFee)
  assert.equal(res.pairSummary.total, res.pairSummary.subtotal + expectedFee)
})

test('impossible budget triggers honest empty state instead of fabricating results', () => {
  const res = runPreviewQuery('Spicy vegetarian food under ₹50')
  assert.equal(res.isEmpty, true)
  assert.equal(res.results.length, 0)
})

test('removing a preference chip re-evaluates catalogue cleanly', () => {
  const prefs = parsePreviewPreferences('Show me Jain-friendly meals.')
  assert.equal(prefs.diet, 'jain')
  const broadened = buildResultFromPreferences({ ...prefs, diet: undefined }, '', SHOWCASE_CATALOG)
  assert.ok(broadened.results.length > 0)
})

test('allergen exclusion filters out dishes carrying that allergen', () => {
  const res = runPreviewQuery('Vegetarian food with no dairy')
  for (const d of res.results) {
    assert.ok(!d.allergens.includes('dairy'), `${d.name} should exclude dairy`)
  }
})
