import test from 'node:test'
import assert from 'node:assert/strict'
import { bend, distractionCap, runEngine, sleepDebtValue, stacksAfterSleep, peakFor, clearSnapshots } from '../src/engine.js'
import { buildFixture, fixtureStats, EXPECTED } from '../src/fixtures.js'

const at = (day, time) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(2026, 11, 10 + day, h, m)
}
let n = 0
const log = (actionId, type, start, end = null, extra = {}) => ({
  id: `t${++n}`, actionId, name: actionId, emoji: '•', type, start: start.toISOString(), end: end?.toISOString() ?? null,
  size: null, createdAt: start.toISOString(), updatedAt: start.toISOString(), ...extra,
})
const sleep = (fromDay, from, toDay, to) => log('sleep', 'timed', at(fromDay, from), at(toDay, to))
const run = (entries, now) => runEngine({ entries, actions: [], now: now.getTime() })
const effect = (r, kind) => r.effects.find((e) => e.kind === kind)?.value ?? 0
const timer = (r, group) => r.timers.filter((t) => t.group === group).reduce((s, t) => s + t.value, 0)
const night9 = () => sleep(-1, '23:00', 0, '08:00')

test('sleep sets the peak and the stacks', () => {
  assert.equal(peakFor(420), 50)
  assert.equal(stacksAfterSleep(0, 420), 2)
  assert.equal(peakFor(540), 85)
  assert.equal(stacksAfterSleep(4, 540), 2)
  const r = run([sleep(0, '01:00', 0, '08:00')], at(0, '09:00'))
  assert.equal(r.breakdown.peak, 50)
  assert.equal(r.state.stacks, 2)
})

test('sleep debt builds and caps', () => {
  const nights = Array.from({ length: 7 }, (_, i) => sleep(i, '01:00', i, '08:00'))
  const r = run(nights, at(6, '10:00'))
  assert.equal(r.state.stacks, 14)
  assert.equal(effect(r, 'sleepDebt'), -28)
  assert.equal(sleepDebtValue(18), -35)
  assert.equal(sleepDebtValue(20), -35)
  assert.equal(stacksAfterSleep(20, 600), 16)
  assert.equal(sleepDebtValue(16), -32)
})

test('naps remove stacks and boost', () => {
  const base = [sleep(0, '02:00', 0, '08:00'), log('nap', 'timed', at(0, '13:00'), at(0, '13:40'))] // 6h: 4 stacks
  let r = run(base, at(0, '14:00'))
  assert.equal(r.state.stacks, 2)
  assert.equal(timer(r, 'napped'), 15)
  r = run([...base, log('nap', 'timed', at(0, '15:00'), at(0, '15:40'))], at(0, '16:00'))
  assert.equal(r.state.stacks, 2)
})

test('distraction counter', () => {
  const d = (from, to) => log('distraction', 'timed', at(0, from), at(0, to))
  assert.equal(effect(run([night9(), d('10:00', '10:14')], at(0, '10:13')), 'distracted'), 0)
  assert.equal(effect(run([night9(), d('10:00', '10:45')], at(0, '10:44')), 'distracted'), -10)
  assert.equal(effect(run([night9(), d('10:00', '13:00')], at(0, '12:59')), 'distracted'), -30)
  const r = run([night9(), d('10:00', '10:45'), d('11:15', '12:00')], at(0, '11:14'))
  assert.ok(r.state.counter < 30)
  assert.equal(effect(r, 'distracted'), 0)
})

test('work fatigue', () => {
  const work = log('work', 'timed', at(0, '09:00'), at(0, '13:00'))
  assert.ok(Math.abs(run([night9(), work], at(0, '12:59')).state.F + 25) < 1e-9)
  assert.ok(Math.abs(run([night9(), work], at(0, '13:29')).state.F + 15) < 1e-9)
  const nap = log('nap', 'timed', at(0, '13:00'), at(0, '13:30'))
  assert.ok(Math.abs(run([night9(), work, nap], at(0, '13:29')).state.F + 5) < 1e-9)
})

test('two coffees', () => {
  const e = [night9(), log('coffee', 'tap', at(0, '09:00')), log('coffee', 'tap', at(0, '11:00'))]
  assert.equal(timer(run(e.slice(0, 2), at(0, '10:59')), 'coffee'), 10)
  assert.equal(timer(run(e, at(0, '11:00')), 'coffee'), 5)
  assert.equal(timer(run(e, at(0, '13:59')), 'coffee'), 5)
  assert.equal(timer(run(e, at(0, '14:00')), 'coffee'), -5)
  assert.equal(timer(run(e, at(0, '15:59')), 'coffee'), -5)
  assert.equal(timer(run(e, at(0, '16:00')), 'coffee'), 0)
})

test('exercise chains', () => {
  const ex = (time, size) => log('exercise', 'sized', at(0, time), null, { size })
  let r = run([night9(), ex('09:00', 'big'), ex('10:00', 'small')], at(0, '10:30'))
  assert.equal(timer(r, 'chain'), 20)
  assert.equal(timer(r, 'small'), 4)
  r = run([night9(), ex('09:00', 'big'), ex('10:00', 'average')], at(0, '10:30'))
  assert.equal(timer(r, 'chain'), 15)
  assert.equal(r.timers.filter((t) => t.group === 'chain').length, 1)
  r = run([night9(), ...['09:00', '09:10', '09:20'].map((t) => ex(t, 'small'))], at(0, '09:30'))
  assert.equal(timer(r, 'small'), 10)
})

test('a meal after 9 hours awake', () => {
  const r = run([night9(), log('meal', 'sized', at(0, '17:00'), null, { size: 'average' })], at(0, '17:00'))
  assert.equal(effect(r, 'hungry'), 0)
  assert.equal(timer(r, 'relief'), 5)
  assert.equal(timer(r, 'full'), -5)
  assert.equal(effect(run([night9()], at(0, '16:59')), 'hungry'), -10)
})

test('mood check effects and a nap', () => {
  const answers = { q1: 0, q2: 0, q3: 0, q4: 0, q5: 0, q6: -2, q7: 0, emotion: 'mad' }
  const e = [night9(), log('mood-check', 'check', at(0, '10:00'), null, { answers })]
  let r = run(e, at(0, '10:30'))
  assert.equal(effect(r, 'upset'), -2)
  assert.equal(effect(r, 'mad'), -2)
  r = run([...e, log('nap', 'timed', at(0, '11:00'), at(0, '11:20'))], at(0, '11:30'))
  assert.equal(effect(r, 'upset'), 0)
  assert.equal(effect(r, 'mad'), 0)
})

test('the bend', () => {
  assert.equal(bend(85, 20, 40), 90)
  assert.equal(bend(30, -20, 40), 20)
})

test('a score always moves Power by at least 1, up to the ends of the scale', () => {
  assert.equal(bend(98, 10, 40), 99) // its share would be 0.4
  assert.equal(bend(3, -10, 40), 2) // its share would be 0.6
  assert.equal(bend(20, -1, 40), 19)
  assert.equal(bend(99.5, 10, 40), 100)
  assert.equal(bend(0.4, -5, 40), 0)
  assert.equal(bend(100, 10, 40), 100)
  assert.equal(bend(0, -10, 40), 0)
  assert.equal(bend(85, 0, 40), 85)
  for (const E of [1, 4, 10, 30]) for (let p = 0; p <= 99; p++) {
    assert.ok(bend(p, E, 40) - p >= 1 - 1e-9)
    assert.ok(100 - p - bend(100 - p, -E, 40) >= 1 - 1e-9)
  }
})

test('the clock arrives last at night', () => {
  const e = [night9(), log('coffee', 'tap', at(0, '23:30')), log('exercise', 'sized', at(0, '22:00'), null, { size: 'average' })]
  assert.ok(run(e, at(1, '02:10')).livePower <= 5)
})

test('edits invalidate saved days', () => {
  clearSnapshots()
  const nights = Array.from({ length: 5 }, (_, i) => sleep(i - 1, '23:00', i, '08:00'))
  const first = run(nights, at(4, '12:00'))
  const changed = [...nights]
  changed[1] = { ...changed[1], start: at(0, '03:00').toISOString(), updatedAt: new Date().toISOString() }
  const second = run(changed, at(4, '12:00'))
  clearSnapshots()
  assert.deepEqual(second.days, run(changed, at(4, '12:00')).days)
  assert.notDeepEqual(first.days, second.days)
})

for (const kind of ['right', 'wrong']) {
  test(`${kind} day scenario`, () => {
    const today = new Date(2026, 11, 20)
    const { entries, day } = buildFixture(kind, today)
    const stats = fixtureStats(runEngine({ entries, actions: [], now: new Date(2026, 11, 20, 12).getTime() }), day)
    const want = EXPECTED[kind]
    console.log(kind, Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Math.round(v * 10) / 10])))
    assert.ok(stats.avg >= want.avg[0] && stats.avg <= want.avg[1], `average ${stats.avg}`)
  })
}

test('a custom action that clears Hungry restarts the hunger clock', () => {
  const action = { id: 'snack', name: 'Snack', emoji: '🍪', type: 'tap', scoring: { enabled: true, tap: { score: 8, duration: 90, maxStacks: 1 }, clears: ['hungry'] } }
  const entries = [night9(), log('snack', 'tap', at(0, '17:00'))]
  const r = runEngine({ entries, actions: [action], now: at(0, '17:30').getTime() })
  assert.equal(effect(r, 'hungry'), 0)
  assert.equal(timer(r, 'custom:snack'), 8)
})

test('each entry carries its live modifier', () => {
  const d = log('distraction', 'timed', at(0, '10:00'), at(0, '12:00'))
  const byAt = (time, entries = [night9(), d]) => run(entries, at(0, time)).byEntry[d.id] ?? {}
  const live = log('distraction', 'timed', at(0, '10:00'))
  const running = (time) => run([night9(), live], at(0, time)).byEntry[live.id]
  assert.deepEqual(running('10:28'), { value: null, left: null, running: true, note: null })
  assert.equal(running('10:29').value, -5)
  assert.equal(running('11:00').value, -15)
  assert.equal(running('11:45').value, -30)
  assert.equal(running('11:45').running, true)
  assert.equal(byAt('12:00').value, -25)
  assert.equal(byAt('12:00').left, 100)
  assert.equal(byAt('12:20').value, -20)
  assert.equal(byAt('13:40').value, undefined)

  const coffee = log('coffee', 'tap', at(0, '09:00'))
  const c = (time) => run([night9(), coffee], at(0, time)).byEntry[coffee.id]
  assert.deepEqual([c('09:00').value, c('09:00').left], [10, 180])
  assert.deepEqual([c('12:00').value, c('12:00').left], [-5, 120])
  assert.equal(c('14:00'), undefined)
})

test('a timer that starts and ends in the same minute stops', () => {
  const work = log('work', 'timed', at(0, '10:00'), at(0, '10:00'))
  const distraction = log('distraction', 'timed', at(0, '10:05'), at(0, '10:05'))
  const journal = log('journaling', 'timed', at(0, '10:10'), at(0, '10:10'))
  const r = run([night9(), work, distraction, journal], at(0, '12:00'))
  assert.equal(r.state.F, 0)
  assert.equal(r.state.counter, 0)
  assert.equal(r.byEntry[work.id], undefined)
  assert.equal(timer(r, 'journaled'), 5)
  const nap = sleep(0, '13:00', 0, '13:00')
  assert.equal(run([night9(), nap], at(0, '14:00')).asleep, false)
})

test("last night's hunger is gone in the morning, and none comes from the clock before 10:00", () => {
  const dinner = log('meal', 'sized', at(0, '12:00'), null, { size: 'average' })
  const nights = [night9(), dinner, sleep(0, '23:00', 1, '07:00')]
  assert.equal(effect(run(nights, at(0, '22:00')), 'hungry'), -10)
  assert.equal(effect(run(nights, at(1, '08:00')), 'hungry'), 0)
  assert.equal(effect(run(nights, at(1, '14:59')), 'hungry'), 0)
  assert.equal(effect(run(nights, at(1, '15:00')), 'hungry'), -10)
  // Up since midnight: 8 hours pass at 08:00, inside the quiet hours.
  const early = [sleep(-1, '16:00', 0, '00:00')]
  assert.equal(effect(run(early, at(0, '09:59')), 'hungry'), 0)
  assert.equal(effect(run(early, at(0, '10:00')), 'hungry'), -10)
  // A mood check that says hungry always counts.
  const said = log('mood-check', 'check', at(0, '08:30'), null, { answers: { q9: -2 } })
  assert.equal(effect(run([...early, said], at(0, '09:00')), 'hungry'), -10)
})

test('default actions use their own changes, and only those', () => {
  const tuned = (id, tuning, entries, now) => runEngine({ entries, actions: [{ id, isDefault: true, tuning }], now: now.getTime() })
  const hunger = (tuning, time) => effect(tuned('meal', tuning, [night9()], at(0, time)), 'hungry')
  assert.equal(hunger({ hungryAfter: 300, high: -4 }, '12:59'), 0)
  assert.equal(hunger({ hungryAfter: 300, high: -4 }, '13:00'), -4)
  assert.equal(hunger({ quietFrom: 600, quietTo: 1080 }, '17:59'), 0)
  assert.equal(hunger({ quietFrom: 600, quietTo: 1080 }, '18:00'), -10)
  const off = tuned('meal', { high: 0 }, [night9()], at(0, '17:00'))
  assert.equal(off.effects.some((e) => e.kind === 'hungry'), false)
  const coffee = [night9(), log('coffee', 'tap', at(0, '09:00'))]
  assert.equal(timer(tuned('coffee', { first: 20 }, coffee, at(0, '10:00')), 'coffee'), 20)
  assert.equal(timer(tuned('coffee', { first: 20 }, coffee, at(0, '12:30')), 'coffee'), -5)
  assert.equal(timer(run(coffee, at(0, '10:00')), 'coffee'), 10) // saved days from the tuned run aren't reused
  assert.equal(tuned('sleep', { h9: 90 }, [night9()], at(0, '10:00')).breakdown.peak, 90)
  const long = [night9(), log('distraction', 'timed', at(0, '10:00'), at(0, '15:00'))]
  assert.equal(effect(tuned('distraction', { max: -10 }, long, at(0, '14:59')), 'distracted'), -10)
  assert.equal(tuned('distraction', { max: -10 }, long, at(0, '14:59')).state.counter, 45)
  assert.equal(distractionCap(), 105)
})

test('the baseline moves from the first full day, and is the plain average from 7 on', () => {
  const nights = Array.from({ length: 10 }, (_, i) => sleep(i - 1, '23:00', i, '08:00'))
  const after = (count) => run(nights.slice(0, count + 1), at(count, '08:30'))
  const mean = (r, n) => r.days.filter((d) => !d.current && !d.estimated).reduce((s, d) => s + d.avg, 0) / n
  assert.equal(run(nights.slice(0, 1), at(0, '12:00')).baseline, 50)
  const two = after(2)
  assert.equal(two.baselineDays, 2)
  assert.notEqual(two.baseline, 50)
  assert.ok(Math.abs(two.baseline - (mean(two, 1) + 5 * 50) / 7) < 1e-9)
  assert.ok(Math.abs(after(7).baseline - mean(after(7), 7)) < 1e-9)
  assert.ok(Math.abs(after(9).baseline - mean(after(9), 9)) < 1e-9)
})
