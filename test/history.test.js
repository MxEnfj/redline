import test from 'node:test'
import assert from 'node:assert/strict'
import { clearSnapshots, runEngine } from '../src/engine.js'
import { fakeHistory } from '../src/fake.js'
import { buildHistory, fitText, thinned, valuesAt } from '../src/history.js'
import { defaultPlans, runOutput } from '../src/output.js'

const at = (day, time) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(2026, 11, day, h, m)
}
const min = (day, time) => at(day, time).getTime() / 60000
let n = 0
const log = (actionId, type, start, end, extra) => ({
  id: `h${++n}`, actionId, type, start: start.toISOString(), end: end?.toISOString() ?? null, size: null,
  createdAt: start.toISOString(), updatedAt: start.toISOString(), ...extra,
})
const sleep = (day) => log('sleep', 'timed', at(day - 1, '23:00'), at(day, '08:00'))
const output = (actionId, start, end, quantity = null, extra) =>
  log(actionId, end ? 'timed' : 'counted', start, end, { kind: 'output', planId: 'freelance', quantity, voided: false, voidedAt: null, ...extra })
const began = { planVersions: [{ at: at(1, '00:00').toISOString(), plans: defaultPlans() }], planSwitches: [{ at: at(1, '00:00').toISOString(), planId: 'freelance', mode: 'now' }] }
const build = (entries, now, { planVersions, planSwitches } = began) => {
  const result = runEngine({ entries, actions: [], now })
  const out = runOutput({ entries, versions: planVersions, switches: planSwitches, now })
  return { result, out, ...buildHistory({ result, output: out, now }) }
}
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`)
const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

test('the average and the output climb over a day and reset at wake-up', () => {
  const entries = [
    sleep(19), sleep(20), sleep(21),
    output('cover-letters', at(20, '10:00'), null, 2),
    output('personal-brand', at(20, '12:00'), at(20, '13:15')),
    output('message-client', at(21, '09:00'), null, 1),
  ]
  const now = at(21, '12:00').getTime()
  const { intraday: c, daily, result, out } = build(entries, now)
  near(valuesAt(c, min(20, '09:59')).output, 0)
  near(valuesAt(c, min(20, '10:00')).output, 33.33)
  near(valuesAt(c, min(20, '12:29')).output, 33.33)
  near(valuesAt(c, min(20, '12:30')).output, 66.67)
  near(valuesAt(c, min(20, '13:00')).output, 100)
  near(valuesAt(c, min(21, '07:59')).output, 100)
  near(valuesAt(c, min(21, '08:00')).output, 0)
  near(valuesAt(c, min(21, '12:00')).output, 33.33)
  // Asleep: Power has no value, the average holds. At wake-up the average starts from Power itself.
  const asleep = valuesAt(c, min(21, '03:00'))
  assert.equal(asleep.power, null)
  near(asleep.avg, result.days.at(-2).avg)
  const woke = valuesAt(c, min(21, '08:00'))
  assert.equal(woke.avg, woke.power)
  // The newest point is what the gauge shows.
  const latest = valuesAt(c, min(21, '12:00'))
  near(latest.power, result.livePower, 0.5)
  near(latest.avg, result.avgPower)
  assert.deepEqual(c.wakes.map((m) => new Date(m * 60000).getHours()), [8, 8, 8])
  assert.equal(c.to - c.from, min(21, '12:00') - c.from)

  assert.deepEqual(daily.map((d) => d.date), ['2026-12-19', '2026-12-20', '2026-12-21'])
  near(daily[1].score, 100)
  near(daily[1].avg, result.days.at(-2).avg)
  near(daily.at(-1).score, out.today.score)
  assert.equal(daily[1].actions, 3)
  assert.equal(daily[1].stacks, 4)
})

test('days before goal plans existed have no score', () => {
  const later = { ...began, planVersions: [{ at: at(20, '12:00').toISOString(), plans: defaultPlans() }] }
  const { daily } = build([sleep(18), sleep(19), sleep(20), sleep(21)], at(21, '12:00').getTime(), later)
  assert.deepEqual(daily.map((d) => d.score), [null, null, 0, 0])
  assert.equal(daily[0].rest, false)
})

test('nights with no sleep logged still give one row a day', () => {
  const entries = [15, 16, 17, 18, 19, 20, 21].map((d) => log('coffee', 'tap', at(d, '09:00')))
  const { daily } = build(entries, at(21, '20:00').getTime())
  assert.equal(new Set(daily.map((d) => d.date)).size, daily.length)
  assert.ok(daily.every((d) => d.avg !== null))
})

test('plan changes are flagged where they took effect', () => {
  const plans = [...defaultPlans(), { ...defaultPlans()[0], id: 'b', title: 'Launch' }]
  const planVersions = [{ at: at(1, '00:00').toISOString(), plans }]
  const nights = [sleep(19), sleep(20), sleep(21)]
  const change = (mode) => ({ planVersions, planSwitches: [...began.planSwitches, { at: at(20, '14:00').toISOString(), planId: 'b', mode, after: at(20, '08:00').toISOString() }] })
  let h = build(nights, at(21, '12:00').getTime(), change('now'))
  assert.deepEqual(h.intraday.flags, [{ at: min(20, '14:00'), title: 'Launch' }])
  assert.deepEqual(h.daily.map((d) => d.flag), [null, 'Launch', null])
  h = build(nights, at(21, '12:00').getTime(), change('next'))
  assert.deepEqual(h.intraday.flags, [{ at: min(21, '08:00'), title: 'Launch' }])
  assert.deepEqual(h.daily.map((d) => d.flag), [null, null, 'Launch'])
})

test('fake history has everything the charts need to show', () => {
  clearSnapshots()
  const now = at(21, '17:00').getTime()
  const fake = fakeHistory(90, now, seeded(7))
  const { daily, intraday: c, result } = build(fake.entries, now, fake)
  assert.ok(daily.length >= 90 && daily.length <= 92, `${daily.length} rows`)
  assert.equal(c.to - c.from, 14 * 1440)
  assert.deepEqual(daily.filter((d) => d.flag).map((d) => d.flag), ['Product launch'])
  assert.ok(daily.some((d) => d.rest) && daily.some((d) => d.score > 100) && daily.some((d) => d.score < d.avg))
  assert.ok(new Set(daily.map((d) => d.actions)).size >= 3)
  assert.ok(daily.every((d) => d.avg >= 0 && d.avg <= 100))
  assert.equal(daily.at(-1).baseline, result.baseline)
  // The same charts come out of a replay resumed from a snapshot.
  assert.deepEqual(build(fake.entries, now, fake).daily, daily)
})

test('asleep, the newest baseline is the one on the homepage', () => {
  const now = at(21, '17:00').getTime()
  const fake = fakeHistory(20, now, seeded(3))
  fake.entries.push(log('sleep', 'timed', at(21, '16:00'), null))
  const { daily, intraday: c, result } = build(fake.entries, now, fake)
  assert.equal(result.asleep, true)
  assert.equal(daily.at(-1).baseline, result.baseline)
  const latest = valuesAt(c, min(21, '17:00'))
  assert.equal(latest.baseline, result.baseline)
  assert.equal(latest.power, null)
})

test('labels are cut and thinned', () => {
  assert.equal(fitText('Freelance', 100), 'Freelance')
  assert.equal(fitText('Product launch', 45), 'Product…')
  assert.equal(fitText('Freelance', 10), '')
  assert.deepEqual(thinned(10, 10, 30), [0, 3, 6, 9])
})
