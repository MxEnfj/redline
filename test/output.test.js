import test from 'node:test'
import assert from 'node:assert/strict'
import { actionError, defaultPlans, everyDay, limitsError, linkWeights, outputDays, runOutput, shares, wholeShares, withAction } from '../src/output.js'

// 21 December 2026 is a Monday.
const at = (day, time) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(2026, 11, day, h, m).toISOString()
}
let n = 0
const base = (start) => ({ id: `o${++n}`, kind: 'output', planId: 'freelance', voided: false, voidedAt: null, end: null, start, createdAt: start, updatedAt: start })
const letters = (day, time, quantity = 1, extra) => ({ ...base(at(day, time)), actionId: 'cover-letters', type: 'counted', quantity, ...extra })
const message = (day, time, quantity = 1, extra) => ({ ...base(at(day, time)), actionId: 'message-client', type: 'counted', quantity, ...extra })
const brand = (day, from, to, extra) => ({ ...base(at(day, from)), actionId: 'personal-brand', type: 'timed', end: to && at(day, to), ...extra })
const sleep = (d1, from, d2, to) => ({ id: `s${++n}`, actionId: 'sleep', type: 'timed', start: at(d1, from), end: to && at(d2, to) })
const versions = [{ at: at(1, '00:00'), plans: defaultPlans() }]
const switches = [{ at: at(1, '00:00'), planId: 'freelance', mode: 'now' }]
const run = (entries, now = at(21, '20:00'), extra) => runOutput({ entries, versions, switches, now: Date.parse(now), ...extra })
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`)
const edited = (change) => {
  const plans = defaultPlans()
  change(plans[0], plans)
  return plans
}
const withPlans = (change) => ({ versions: [{ at: at(1, '00:00'), plans: edited(change) }] })

test('worked examples', () => {
  near(run([]).today.score, 0)
  near(run([letters(21, '10:00', 2), message(21, '11:00'), brand(21, '12:00', '12:30')]).today.score, 100)
  near(run([letters(21, '10:00', 4), message(21, '11:00'), brand(21, '12:00', '13:30')]).today.score, 200)
  near(run([letters(21, '10:00', 4)]).today.score, 66.67)
  const six = Array.from({ length: 6 }, (_, i) => letters(21, `1${i}:00`))
  const r = run(six)
  near(r.today.score, 66.67)
  six.forEach((e, i) => {
    near(r.gains[e.id].gain, i < 4 ? 16.67 : 0)
    assert.equal(r.gains[e.id].note, i < 4 ? null : 'over max')
  })
})

test('an entry that crosses max earns only what fits', () => {
  const [a, b] = [letters(21, '10:00', 3), letters(21, '11:00', 3)]
  const r = run([a, b])
  near(r.gains[b.id].gain, 16.67)
  assert.equal(r.gains[b.id].note, '2 over max')
})

test('only full blocks count, added up over the day', () => {
  const [a, b, c] = [brand(21, '09:00', '09:20'), brand(21, '10:00', '10:30'), brand(21, '11:00', '11:15')]
  assert.equal(run([a]).today.rows[2].done, 0)
  const r = run([a, b])
  assert.equal(r.today.rows[2].done, 1)
  assert.equal(r.gains[a.id].gain, 0)
  assert.equal(r.gains[a.id].note, null)
  near(r.gains[b.id].gain, 33.33)
  near(run([a, b, c]).gains[c.id].gain, 33.33)
  // A running timer counts as it goes.
  near(run([brand(21, '19:00', null)], at(21, '19:29')).today.score, 0)
  near(run([brand(21, '19:00', null)], at(21, '19:30')).today.score, 33.33)
})

test('weights', () => {
  const [plan] = defaultPlans()
  shares(plan.actions, 'equal', 0).forEach((w) => near(w, 33.33))
  assert.deepEqual(shares(plan.actions, 'average', 0), [50, 25, 25])
  assert.deepEqual(shares([1, 1, 8].map((avg) => ({ avg })), 'average', 0), [10, 10, 80])
  let w = [50, 30, 20]
  for (const [i, v] of [[0, 80], [1, 55], [2, 0], [0, 100], [1, 40], [2, 7]]) {
    w = linkWeights(w, i, v)
    near(w.reduce((a, b) => a + b), 100)
    assert.equal(wholeShares(w).reduce((a, b) => a + b), 100)
  }
  linkWeights([50, 30, 20], 0, 80).forEach((v, i) => near(v, [80, 12, 8][i]))
  const four = withAction(plan.actions, { id: 'x', avg: 1 })
  shares(four, 'equal', 0).forEach((v) => assert.equal(v, 25))
  shares(four, 'custom', 0).forEach((v) => near(v, 25))
  // 16 stacks of an 80% action with average 8
  const big = withPlans((p) => {
    p.weightMode = 'average'
    p.actions[0] = { ...p.actions[0], avg: 1 }
    p.actions[2] = { ...p.actions[2], type: 'counted', avg: 8, max: 16 }
  })
  near(run([brand(21, '10:00', null, { type: 'counted', quantity: 16 })], undefined, big).today.score, 160)
})

test('the weekday schedule hides, renormalizes and overrides', () => {
  const off = withPlans((p) => (p.actions[1].days[0].on = false)) // Monday
  const e = message(21, '10:00')
  const r = run([letters(21, '09:00', 2), e], undefined, off)
  assert.deepEqual(r.today.rows.map((x) => x.weight), [50, 50])
  assert.equal(r.today.off[0].id, 'message-client')
  near(r.today.score, 50)
  assert.equal(r.gains[e.id].note, 'not scheduled')
  assert.equal(run([], undefined, { ...off, weekday: 1 }).today.rows.length, 3)
  const more = withPlans((p) => (p.actions[0].days[0] = { on: true, min: null, avg: 4, max: 8 }))
  near(run([letters(21, '09:00', 2)], undefined, more).today.score, 16.67)
  assert.equal(run([], undefined, withPlans((p) => p.actions.forEach((a) => (a.days[0].on = false)))).today.score, null)
  assert.equal(run([], undefined, withPlans((p) => (p.actions = []))).today.score, null)
  const custom = withPlans((p) => {
    p.weightMode = 'custom'
    p.actions.forEach((a, i) => (a.weight = [60, 20, 20][i]))
    p.actions[2].days[0].on = false
  })
  assert.deepEqual(run([], undefined, custom).today.rows.map((x) => x.weight), [75, 25])
})

test('limits are checked', () => {
  assert.equal(limitsError({ min: 0, avg: 1, max: 1 }), null)
  assert.match(limitsError({ min: 0, avg: 0, max: 1 }), /Average/)
  assert.match(limitsError({ min: 0, avg: 1, max: 0 }), /Max/)
  assert.match(limitsError({ min: 3, avg: 2, max: 4 }), /Min/)
  assert.match(limitsError({ min: 1, avg: 5, max: 4 }), /above max/)
  assert.match(limitsError({ min: 1, avg: 1.5, max: 4 }), /whole/)
  const a = { type: 'timed', stackMins: 30, min: 0, avg: 1, max: 3, days: everyDay() }
  assert.equal(actionError(a), null)
  assert.match(actionError({ ...a, stackMins: 7 }), /steps of 5/)
  a.days[1].avg = 9
  assert.match(actionError(a), /^Tuesday/)
  a.days[1].on = false
  assert.equal(actionError(a), null)
})

const starts = (entries, now) => outputDays(entries, Date.parse(now)).map((d) => {
  const x = new Date(d.start)
  return `${x.getDate()} ${x.getHours()}:${String(x.getMinutes()).padStart(2, '0')}`
})

test('a day runs from sleep end to sleep end', () => {
  const nights = [sleep(19, '23:00', 20, '08:00'), sleep(21, '01:30', 21, '09:00')]
  assert.deepEqual(starts(nights, at(21, '12:00')), ['19 0:00', '20 8:00', '21 9:00'])
  // Still up, and still asleep, past midnight: the day holds.
  assert.deepEqual(starts(nights.slice(0, 1), at(21, '00:30')), ['19 0:00', '20 8:00'])
  assert.deepEqual(starts([nights[0], sleep(21, '01:30', 21, null)], at(21, '08:00')), ['19 0:00', '20 8:00'])
  const r = run([...nights, letters(21, '00:40', 2)], at(21, '10:00'))
  near(r.today.score, 0)
  near(r.days[0].score, 33.33)
})

test('with no sleep end it rolls over at midnight', () => {
  const e = letters(20, '22:00', 2)
  assert.deepEqual(starts([e], at(21, '00:00')), ['20 0:00', '21 0:00'])
  near(run([e], at(20, '23:59')).today.score, 33.33)
  near(run([e], at(21, '00:00')).today.score, 0)
  // Woke Sunday 8:00 and never logged the next night: Monday starts at midnight.
  assert.deepEqual(starts([sleep(19, '23:00', 20, '08:00')], at(21, '09:00')), ['19 0:00', '20 8:00', '21 0:00'])
})

test('edits reach today and forward only', () => {
  const entries = [letters(20, '10:00', 2), letters(21, '10:00', 2)]
  const v = [...versions, { at: at(21, '11:00'), plans: edited((p) => (p.actions[0].avg = 4)) }]
  const r = run(entries, undefined, { versions: v })
  near(r.days[0].score, 33.33)
  near(r.today.score, 16.67)
  // Editing the past entry rescales it with that day's own numbers.
  near(run([letters(20, '10:00', 3), entries[1]], undefined, { versions: v }).days[0].score, 50)
})

test('switching plans mid-day', () => {
  const plans = edited((p, all) => all.push({ ...defaultPlans()[0], id: 'b', title: 'B' }))
  const v = [{ at: at(1, '00:00'), plans }]
  const to = (mode, planId = 'b', time = '12:00') => ({ at: at(21, time), planId, mode, after: at(21, '08:00') })
  const early = letters(21, '10:00', 2)
  const night = sleep(20, '23:00', 21, '08:00')

  let r = run([night, early], undefined, { versions: v, switches: [...switches, to('next')] })
  assert.equal(r.today.plan.id, 'freelance')
  assert.equal(r.next.id, 'b')
  near(r.today.score, 33.33)
  r = run([night, early, sleep(21, '23:00', 22, '07:00')], at(22, '09:00'), { versions: v, switches: [...switches, to('next')] })
  assert.equal(r.today.plan.id, 'b')
  assert.equal(r.next, null)
  // Picking the current plan again cancels the change.
  assert.equal(run([night], undefined, { versions: v, switches: [...switches, to('next'), to('now', 'freelance', '13:00')] }).next, null)

  const gone = { ...early, voided: true, voidedAt: at(21, '12:00') }
  const fresh = letters(21, '13:00', 1, { planId: 'b' })
  r = run([night, gone, fresh], undefined, { versions: v, switches: [...switches, to('now')] })
  assert.equal(r.today.plan.id, 'b')
  near(r.today.score, 16.67)
  near(r.gains[gone.id].gain, 33.33)
  assert.equal(r.gains[gone.id].voided, true)
})
