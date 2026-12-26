import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  PENDING_TTL_MS,
  clearPendingPrompt,
  consumePendingPrompt,
  peekPendingPrompt,
  sanitizePromptInput,
  savePendingPrompt,
} from '../src/hooks/useLandingIntent.ts'

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _dump: () => Object.fromEntries(map.entries()),
  }
}

test('valid prompt is saved and consumed once (prevents duplicate replay)', () => {
  const storage = createMemoryStorage()
  const now = 1_700_000_000_000
  const saved = savePendingPrompt('  Find me spicy veg food under ₹300  ', { storage, now })
  assert.equal(saved, 'Find me spicy veg food under ₹300')

  const first = consumePendingPrompt({ storage, now: now + 5_000 })
  assert.equal(first, 'Find me spicy veg food under ₹300')

  // Duplicate consume (e.g. refresh or navigation back) returns null
  const second = consumePendingPrompt({ storage, now: now + 6_000 })
  assert.equal(second, null)
})

test('expired pending prompt (> 15 min TTL) is rejected and cleared', () => {
  const storage = createMemoryStorage()
  const now = 1_700_000_000_000
  savePendingPrompt('Paneer butter masala', { storage, now })

  const expired = consumePendingPrompt({ storage, now: now + PENDING_TTL_MS + 1 })
  assert.equal(expired, null)
  assert.deepEqual(storage._dump(), {})
})

test('far-future forged timestamp is rejected and cleared', () => {
  const storage = createMemoryStorage()
  const now = 1_700_000_000_000
  storage.setItem(
    'twiggy_pending_hero_prompt',
    JSON.stringify({ prompt: 'Injected future prompt', createdAt: now + 10 * 60 * 1000 }),
  )

  assert.equal(consumePendingPrompt({ storage, now }), null)
  assert.deepEqual(storage._dump(), {})
})

test('malformed JSON and wrong shapes are rejected and cleared', () => {
  const storage = createMemoryStorage()
  const now = 1_700_000_000_000

  for (const bad of ['{not json', 'null', '123', '"hello"', '{"prompt":42,"createdAt":1}', '{"prompt":"","createdAt":1700000000000}']) {
    storage.setItem('twiggy_pending_hero_prompt', bad)
    assert.equal(consumePendingPrompt({ storage, now }), null)
    assert.deepEqual(storage._dump(), {})
  }
})

test('control chars are sanitized and length is capped at 240 chars', () => {
  const longPrompt = `Order\u0000\u0007\n\t biryani ${'extra '.repeat(60)}`
  const clean = sanitizePromptInput(longPrompt)
  assert.ok(!/[\u0000-\u001F\u007F]/.test(clean))
  assert.ok(clean.length <= 240)
})

test('clearPendingPrompt prevents second account from inheriting first account prompt', () => {
  const storage = createMemoryStorage()
  const now = 1_700_000_000_000
  savePendingPrompt('Account A private craving', { storage, now })

  // Simulate logout before another user logs in
  clearPendingPrompt(storage)
  assert.equal(consumePendingPrompt({ storage, now: now + 1_000 }), null)
})

test('action-oriented / order prompt is preserved safely as plain text string', () => {
  const storage = createMemoryStorage()
  const now = 1_700_000_000_000
  const raw = 'Place an order for 10 Hyderabadi biryanis right now'
  savePendingPrompt(raw, { storage, now })

  // consumePendingPrompt returns plain string only — caller (App.tsx) restores to composer, never executes
  const restored = consumePendingPrompt({ storage, now: now + 2_000 })
  assert.equal(restored, raw)
})

test('peekPendingPrompt previews saved prompt without consuming it', () => {
  const storage = createMemoryStorage()
  const now = 1_700_000_000_000
  savePendingPrompt('Jain dosa under ₹250', { storage, now })

  assert.equal(peekPendingPrompt({ storage, now: now + 1_000 }), 'Jain dosa under ₹250')
  assert.equal(peekPendingPrompt({ storage, now: now + 2_000 }), 'Jain dosa under ₹250')
  assert.equal(consumePendingPrompt({ storage, now: now + 3_000 }), 'Jain dosa under ₹250')
  assert.equal(peekPendingPrompt({ storage, now: now + 4_000 }), null)
})
