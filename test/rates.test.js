import test from 'node:test'
import assert from 'node:assert/strict'
import { SCORING } from '../src/engine.js'
import { tileRate } from '../src/rates.js'

const text = (action) => tileRate(action)?.text ?? null
const builtIn = (id) => text({ id, isDefault: true })
const custom = (type, scoring) => text({ id: 'x', type, isDefault: false, scoring: { enabled: true, ...scoring } })

test('default tiles read the engine config', () => {
  assert.deepEqual(['work', 'distraction', 'nap', 'coffee', 'journaling', 'meal', 'exercise', 'mood-check'].map(builtIn),
    ['−5/h*', '−5/15min*', '+5/10min*', '+10*', '+5*', 'variable*', 'variable*', null])
  const before = SCORING.work.perHour
  SCORING.work.perHour = -7
  assert.equal(builtIn('work'), '−7/h*')
  SCORING.work.perHour = before
  assert.equal(tileRate({ id: 'work', isDefault: true }).tone, 'neg')
  assert.equal(tileRate({ id: 'coffee', isDefault: true }).tone, 'pos')
})

test('custom tiles are built from their scoring fields', () => {
  assert.equal(custom('tap', { tap: { score: 8, duration: 90, maxStacks: 1 } }), '+8')
  assert.equal(custom('tap', { tap: { score: 8, duration: 90, maxStacks: 1 }, clears: ['hungry'] }), '+8*')
  assert.equal(custom('timed', { timed: { score: -3, interval: 120, cap: 20 } }), '−3/2h')
  assert.equal(custom('timed', { timed: { score: 4, interval: 60, cap: 20 } }), '+4/h')
  assert.equal(custom('sized', { sized: { low: { score: 0 }, average: { score: 5 }, big: { score: 9 } } }), 'variable*')
  assert.equal(custom('tap', { tap: { score: 0 } }), null)
  assert.equal(text({ id: 'x', type: 'tap', isDefault: false, scoring: { enabled: false, tap: { score: 8 } } }), null)
  assert.equal(text({ id: 'x', type: 'tap', isDefault: false, scoring: null }), null)
})
