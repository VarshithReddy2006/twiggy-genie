import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SHOWCASE_CATALOG } from '../src/data/demoCatalog.ts'
import {
  buildResultFromPreferences,
  parsePreviewPreferences,
  runPreviewQuery,
} from '../src/utils/geniePreviewEngine.ts'

test('spicy vegetarian under ₹300 strictly obeys diet, spice, and total incl. fee', () => {
  const res = runPreviewQuery('Find spicy vegetarian food under ₹300.')
  assert.equal(res.isEmpty, false)
  assert.ok(res.results.length > 0)
  for (const d of res.results) {
    assert.equal(d.vegType, 'veg')
    assert.ok(d.spiceLevel >= 3, `${d.name} spice ${d.spiceLevel} should be >= 3`)
    assert.ok(d.total <= 300, `${d.name} total ${d.total} should be <= 300`)
  }
})

test('contextual follow-up "Which option arrives fastest?" sorts prior results by ETA', () => {
  const turn1 = runPreviewQuery('Find spicy vegetarian food under ₹300.')
  const turn2 = runPreviewQuery('Which option arrives fastest?', turn1.preferences, turn1.results)
  assert.equal(turn2.preferences.sortBy, 'fastest')
  assert.equal(turn2.preferences.diet, 'veg')
  assert.equal(turn2.isEmpty, false)
  for (let i = 1; i < turn2.results.length; i++) {
    assert.ok(turn2.results[i].etaMinutes >= turn2.results[i - 1].etaMinutes)
  }
  assert.equal(turn2.highlightedDishId, turn2.results[0].dishId)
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
  assert.equal(turn2.preferences.sortBy, 'cheapest')
  assert.ok(turn2.preferences.maxTotal !== undefined && turn2.preferences.maxTotal < prevMax)
  for (const d of turn2.results) {
    assert.ok(d.total <= turn2.preferences.maxTotal)
  }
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
