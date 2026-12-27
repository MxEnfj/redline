import test from 'node:test'
import assert from 'node:assert/strict'
import { clearSnapshots, ownKind, runEngine } from '../src/engine.js'
import { explain } from '../src/explain.js'
import { forecast } from '../src/forecast.js'

const at = (day, time) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(2026, 11, 10 + day, h, m)
}
let n = 0
const log = (actionId, type, start, end = null, extra = {}) => ({
  id: `t${++n}`, actionId, name: actionId, emoji: '•', type, start: start.toISOString(), end: end?.toISOString() ?? null,
  size: null, createdAt: start.toISOString(), updatedAt: start.toISOString(), ...extra,
})
const night = (day) => log('sleep', 'timed', at(day - 1, '23:00'), at(day, '08:00'))
const ACTIONS = [
  { id: 'coffee', emoji: '☕', name: 'Coffee', type: 'tap', isDefault: true },
  { id: 'nap', emoji: '💤', name: 'Nap', type: 'timed', isDefault: true },
  { id: 'beer', emoji: '🍺', name: 'Beer', type: 'tap', scoring: null },
]
const effect = (extra) => ({
  id: 'ache', emoji: '🤕', name: 'Headache', value: -8, mins: 120, startedBy: ['beer'], clearedBy: ['nap'],
  createdAt: at(-5, '00:00').toISOString(), deletedAt: null, ...extra,
})
const run = (entries, now, fx) => runEngine({ entries, actions: ACTIONS, ownFx: [fx].flat(), now: now.getTime() })
const found = (r, id = 'ache') => r.effects.find((e) => e.kind === ownKind(id))

test('a custom effect starts with its action, counts its points and runs out after its length', () => {
  const entries = [night(0), log('beer', 'tap', at(0, '10:00'))]
  assert.equal(found(run(entries, at(0, '09:59'), effect())), undefined)
  const r = run(entries, at(0, '10:30'), effect())
  assert.deepEqual([found(r).value, found(r).left, found(r).name], [-8, 90, 'Headache'])
  assert.ok(r.livePower < run(entries, at(0, '10:30'), []).livePower)
  assert.equal(r.byEntry[entries[1].id].value, -8)
  assert.ok(found(run(entries, at(0, '11:59'), effect())))
  assert.equal(found(run(entries, at(0, '12:00'), effect())), undefined)
})

test('an effect that raises Power raises it', () => {
  const entries = [night(0), log('beer', 'tap', at(0, '10:00'))]
  assert.ok(run(entries, at(0, '10:30'), effect({ value: 8 })).livePower > run(entries, at(0, '10:30'), []).livePower)
})

test('logging the starter again restarts it, without stacking', () => {
  const r = run([night(0), log('beer', 'tap', at(0, '10:00')), log('beer', 'tap', at(0, '11:00'))], at(0, '11:30'), effect())
  assert.deepEqual([found(r).value, found(r).left], [-8, 90])
})

test('"until cleared" lasts through the night and ends with the action that clears it, when that ends', () => {
  const fx = effect({ mins: null })
  const entries = [night(0), log('beer', 'tap', at(0, '10:00')), night(1), log('nap', 'timed', at(1, '14:00'), at(1, '14:20'))]
  const r = run(entries, at(1, '14:10'), fx)
  assert.deepEqual([found(r).left, found(r).state, found(r).clears], [null, 'until cleared', 'Cleared by 💤 Nap'])
  assert.equal(found(run(entries, at(1, '14:20'), fx)), undefined)
})

test('sleep can start or clear one, at wake', () => {
  const entries = [night(0), log('beer', 'tap', at(0, '22:30')), night(1)]
  assert.equal(found(run(entries, at(1, '08:30'), effect({ mins: null, clearedBy: ['sleep'] }))), undefined)
  assert.equal(found(run(entries, at(1, '08:30'), effect({ startedBy: ['sleep'] }))).left, 90)
})

test('it only counts between being made and being deleted', () => {
  const entries = [night(0), log('beer', 'tap', at(0, '10:00'))]
  assert.equal(found(run(entries, at(0, '10:30'), effect({ createdAt: at(0, '10:15').toISOString() }))), undefined)
  const gone = effect({ deletedAt: at(0, '10:20').toISOString() })
  assert.ok(found(run(entries, at(0, '10:19'), gone)))
  assert.equal(found(run(entries, at(0, '10:20'), gone)), undefined)
  assert.equal(found(run([night(0), log('beer', 'tap', at(0, '10:25'))], at(0, '10:30'), gone)), undefined)
})

test('a snapshot from before an edit is never reused', () => {
  const entries = [night(0), log('beer', 'tap', at(0, '22:00')), night(1)]
  clearSnapshots()
  const long = { mins: 1440 }
  assert.equal(found(run(entries, at(1, '09:00'), effect(long))).value, -8)
  assert.equal(found(run(entries, at(1, '09:00'), effect({ ...long, value: -3 }))).value, -3)
})

test('the forecast sees it end, and says so', () => {
  const entries = [night(0), log('beer', 'tap', at(0, '10:00'))]
  const r = run(entries, at(0, '11:30'), effect({ value: -30 }))
  const f = forecast({ result: r, baseline: 50 })
  const powerAt = (time) => f.curve.find(([m]) => m === at(0, time).getTime() / 60000)[1]
  assert.ok(powerAt('12:05') > powerAt('11:55') + 5)
  assert.ok(f.window.why.lines.some((l) => l.name === 'Headache passing' && l.points > 0))
})

test('the "?" text says what an action does to your effects', () => {
  assert.deepEqual(explain(ACTIONS[2], [effect()]).at(-1), ['Your effects', ['Starts 🤕 Headache: −8 for 2h.']])
  assert.deepEqual(explain(ACTIONS[1], [effect()]).at(-1), ['Your effects, when it ends', ['Clears 🤕 Headache.']])
  assert.ok(!explain(ACTIONS[0], [effect()]).some(([h]) => h.startsWith('Your effects')))
})
