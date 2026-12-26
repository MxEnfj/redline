import test from 'node:test'
import assert from 'node:assert/strict'
import { slicesOf, timeUse } from '../src/timeuse.js'
import { minimumAlert } from '../src/minimums.js'
import { TUNING, changesFrom, fromField, toField } from '../src/tuning.js'
import { SCORING, runEngine } from '../src/engine.js'
import { fakeHistory } from '../src/fake.js'
import { runOutput } from '../src/output.js'

const at = (day, h, m = 0) => new Date(2026, 11, day, h, m)
let n = 0
const timer = (actionId, start, end = null) => ({ id: `u${++n}`, actionId, name: actionId, emoji: '•', type: 'timed', start: start.toISOString(), end: end?.toISOString() ?? null })
const tap = (actionId, start, extra) => ({ id: `u${++n}`, actionId, name: actionId, emoji: '•', type: 'tap', start: start.toISOString(), end: null, ...extra })
const mins = (bucket) => Object.fromEntries(bucket.items.map((x) => [x.id, x.mins]))
const total = (b) => b.items.reduce((s, x) => s + x.mins, 0) + b.untracked + b.left

test('time is split over calendar days and always adds up', () => {
  const use = timeUse([tap('coffee', at(20, 9)), timer('sleep', at(20, 23), at(21, 7)), timer('work', at(21, 9), at(21, 11, 30))], at(21, 14).getTime())
  const [today, yesterday] = use.days
  assert.deepEqual(mins(today), { sleep: 420, work: 150 })
  assert.equal(today.left, 600)
  assert.equal(today.untracked, 14 * 60 - 570)
  assert.equal(total(today), 1440)
  assert.deepEqual(mins(yesterday), { sleep: 60 })
  assert.equal(yesterday.untracked, 14 * 60) // counts from the first log, at 09:00
  assert.equal(use.all.items[0].mins, 480)
  assert.equal(use.all.left, 0)
  assert.equal(total(use.all), 29 * 60)
})

test('with timers running together, the last one started gets the time', () => {
  const use = timeUse([timer('work', at(21, 9), at(21, 17)), timer('nap', at(21, 12), at(21, 13)), timer('sleep', at(21, 16))], at(21, 20).getTime())
  assert.deepEqual(mins(use.days[0]), { work: 360, sleep: 240, nap: 60 })
})

test('seven things, then Other; colours never clash', () => {
  const list = Array.from({ length: 9 }, (_, i) => timer(`a${i}`, at(21, i), at(21, i, 50 - i)))
  const use = timeUse(list, at(21, 12).getTime())
  const slices = slicesOf(use.days[0], use.things)
  assert.deepEqual(slices.map((s) => s.kind), [...Array(7).fill('thing'), 'other', 'untracked', 'left'])
  assert.equal(slices[7].mins, 43 + 42)
  assert.equal(new Set(slices.slice(0, 7).map((s) => s.slot)).size, 7)
  assert.ok(Math.abs(slices.reduce((s, x) => s + x.share, 0) - 1) < 1e-9)
  assert.equal(timeUse([], 0), null)
})

test('a year of history adds up, quickly', () => {
  const now = at(21, 15).getTime()
  const { entries } = fakeHistory(365, now)
  const began = performance.now()
  const use = timeUse(entries, now)
  assert.ok(performance.now() - began < 500)
  // Every full day is as long as its calendar day (23 to 25 hours when the clocks change).
  for (const d of use.days.slice(0, -1)) {
    const next = new Date(d.start)
    next.setDate(next.getDate() + 1)
    assert.equal(total(d), (next - d.start) / 60000)
    assert.ok(d.untracked >= 0)
  }
})

test('minimums: quiet early, urgent near the end of the day or before a Power drop', () => {
  const today = { rows: [{ min: 1, done: 0 }, { min: 2, done: 2 }, { min: 0, done: 0 }] }
  const cast = (left, extra) => ({ asleep: false, nowM: 1000, sleepM: 1000 + left, past: false, conditions: [false, false, false], window: null, ...extra })
  assert.equal(minimumAlert(today, cast(600)).rows.length, 1)
  assert.equal(minimumAlert(today, cast(600)).urgent, false)
  assert.equal(minimumAlert(today, cast(180)).reason, 'ending')
  assert.equal(minimumAlert(today, cast(-5, { past: true })).reason, 'late')
  const drop = minimumAlert(today, cast(600, { conditions: [false, true, false], window: { kind: 'down', to: 30, by: 1090 } }))
  assert.deepEqual([drop.reason, drop.power], ['power', { to: 30, at: 1090 }])
  assert.equal(minimumAlert({ rows: [{ min: 1, done: 1 }] }, cast(10)), null)
  assert.equal(minimumAlert(today, cast(600, { asleep: true })), null)
})

test('every number behind a default action can be edited, and comes back the same', () => {
  assert.deepEqual(Object.keys(TUNING).sort(), Object.keys(SCORING).sort())
  for (const [id, groups] of Object.entries(TUNING)) {
    const fields = groups.flatMap((g) => g.fields)
    assert.deepEqual(fields.map((f) => f.key).sort(), Object.keys(SCORING[id]).sort(), id)
    const values = Object.fromEntries(fields.map((f) => [f.key, fromField(f, toField(f, SCORING[id][f.key]))]))
    assert.deepEqual(values, SCORING[id])
    assert.equal(changesFrom(id, values), null)
  }
  const field = (id, key) => TUNING[id].flatMap((g) => g.fields).find((f) => f.key === key)
  assert.equal(fromField(field('meal', 'hungryAfter'), '6,5'), 390)
  assert.equal(fromField(field('meal', 'high'), '4'), -4)
  assert.equal(fromField(field('meal', 'high'), '-4'), -4)
  assert.equal(fromField(field('meal', 'quietTo'), '09:30'), 570)
  assert.equal(fromField(field('coffee', 'first'), ''), null)
  assert.deepEqual(changesFrom('coffee', { ...SCORING.coffee, first: 12 }), { first: 12 })
})

test('a note changes no score', () => {
  const now = at(21, 15).getTime()
  const { entries, planVersions: versions, planSwitches: switches } = fakeHistory(5, now)
  const note = { id: 'note1', actionId: 'note', name: 'x', emoji: '📝', type: 'note', title: 'x', text: 'y', start: at(21, 14).toISOString(), end: null, createdAt: at(21, 14).toISOString(), updatedAt: at(21, 14).toISOString() }
  const power = (list) => runEngine({ entries: list, actions: [], now }).livePower
  const score = (list) => runOutput({ entries: list, versions, switches, now }).today.score
  assert.equal(power([...entries, note]), power(entries))
  assert.equal(score([...entries, note]), score(entries))
})
