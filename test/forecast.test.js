import test from 'node:test'
import assert from 'node:assert/strict'
import { runEngine } from '../src/engine.js'
import { FORECAST, bedtimeAfter, forecast } from '../src/forecast.js'

const at = (day, time) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(2026, 11, 10 + day, h, m)
}
const minute = (day, time) => at(day, time).getTime() / 60000
let n = 0
const log = (actionId, type, start, end = null, extra = {}) => ({
  id: `f${++n}`, actionId, name: actionId, emoji: '•', type, start: start.toISOString(), end: end?.toISOString() ?? null,
  size: null, createdAt: start.toISOString(), updatedAt: start.toISOString(), ...extra,
})
const night9 = () => log('sleep', 'timed', at(-1, '23:00'), at(0, '08:00'))
const meal = (time, size = 'low') => log('meal', 'sized', at(0, time), null, { size })
const coffee = (time) => log('coffee', 'tap', at(0, time))
const run = (entries, now) => runEngine({ entries, actions: [], now: now.getTime() })
const cast = (entries, now, extra = {}) => forecast({ result: run(entries, now), baseline: 50, ...extra })
const powerAt = (f, m) => f.curve.find(([x]) => x === m)[1]

test('the forecast matches what the engine says once that time comes', () => {
  const entries = [night9(), coffee('09:00'), meal('12:00', 'big'), log('work', 'timed', at(0, '10:00')), log('distraction', 'timed', at(0, '11:00'), at(0, '12:10'))]
  const f = cast(entries, at(0, '12:30'))
  for (const time of ['12:31', '13:00', '14:00', '16:20', '19:00', '21:30', '23:45']) {
    assert.equal(powerAt(f, minute(0, time)), run(entries, at(0, time)).livePower, time)
  }
  assert.equal(f.curve.at(-1)[0], minute(1, '01:59'))
})

test('the morning projection matches a logged 9h night from the sleep time', () => {
  const entries = [night9(), meal('20:00', 'average')]
  const f = cast(entries, at(0, '20:30'))
  assert.equal(f.morning.at, minute(1, '12:00'))
  const slept = [...entries, log('sleep', 'timed', at(1, '02:00'), at(1, '11:00'))]
  assert.equal(f.morning.power, run(slept, at(1, '12:00')).livePower)
})

test('forecasting does not change the state it starts from', () => {
  const result = run([night9(), log('work', 'timed', at(0, '09:00'))], at(0, '11:00'))
  const before = structuredClone(result.resume)
  forecast({ result, baseline: 50 })
  assert.deepEqual(result.resume, before)
})

test('check 1: the coffee wear-off lands on the minute', () => {
  const f = cast([night9(), coffee('09:00'), meal('09:00')], at(0, '11:30'))
  assert.ok(powerAt(f, minute(0, '11:59')) - powerAt(f, minute(0, '12:00')) > 10)
  assert.deepEqual(f.conditions, [true, false, false])
  assert.deepEqual(f.red, [minute(0, '11:59'), minute(0, '12:00')])
  assert.equal(f.window.recovery, null)
})

test('check 2: big meal and coffee wearing off, over 20', () => {
  const f = cast([night9(), meal('12:00', 'average'), coffee('19:00'), meal('20:30', 'big')], at(0, '20:45'))
  assert.deepEqual(f.conditions, [true, true, false])
  assert.equal(f.marks, 2)
  assert.ok(f.window.drop > 20)
  assert.equal(f.window.by, minute(0, '22:00'))
  assert.deepEqual(f.window.recovery, { type: 'clock', at: minute(0, '22:30') })
})

test('check 3: a draining distraction cancels a coffee crash', () => {
  const f = cast([night9(), coffee('11:30'), meal('12:30'), log('distraction', 'timed', at(0, '12:00'), at(0, '13:50'))], at(0, '13:55'))
  assert.equal(f.conditions[1], false)
  assert.equal(f.window.warn, false)
})

test('check 4: a running distraction gets both lines', () => {
  const f = cast([night9(), meal('19:00', 'average'), log('distraction', 'timed', at(0, '20:15'))], at(0, '21:00'))
  assert.equal(f.window.kind, 'down')
  assert.deepEqual(f.window.recovery, { type: 'sleep' })
  assert.equal(f.window.stop.kind, 'up')
  assert.ok(f.window.stop.to > f.power)
})

test('recovery that needs a running timer to end', () => {
  const f = cast([night9(), meal('10:00'), log('distraction', 'timed', at(0, '10:00'))], at(0, '10:05'))
  assert.equal(f.conditions[1], true)
  assert.deepEqual(f.window.recovery, { type: 'stop' })
})

test('checks 5 and 6: a quiet afternoon', () => {
  const f = cast([night9(), meal('12:00')], at(0, '12:30'))
  assert.deepEqual(f.conditions, [false, false, false])
  assert.equal(f.marks, 0)
  assert.equal(f.window.warn, false)
  assert.equal(f.window.average, f.power)
  assert.equal(f.morning.warn, false)
})

test('check 7: the evening decline is a later trough without a mark', () => {
  const f = cast([night9(), meal('12:00')], at(0, '12:30'))
  assert.equal(f.troughs.length, 1)
  assert.equal(f.troughs[0].start, minute(0, '20:00')) // hungry 8 hours after the meal, then the night steps
  assert.deepEqual(f.troughs[0].recovery, { type: 'sleep' })
  assert.equal(f.marks, 0)
})

test('a poor morning against the baseline', () => {
  const entries = [night9(), meal('09:00')]
  assert.equal(cast(entries, at(0, '14:00'), { baseline: 83 + 20 }).conditions[2], false)
  const f = cast(entries, at(0, '14:00'), { baseline: 83 + 21 })
  assert.equal(f.conditions[2], true)
  assert.equal(f.morning.gap, -21)
})

test('sleep time: clipped window, past it, asleep', () => {
  assert.equal(bedtimeAfter(minute(0, '08:00'), 120), minute(1, '02:00'))
  assert.equal(bedtimeAfter(minute(0, '00:30'), 120), minute(1, '02:00'))
  assert.equal(bedtimeAfter(minute(0, '08:00'), 23 * 60), minute(0, '23:00'))
  const entries = [night9(), meal('20:00')]
  const late = cast(entries, at(1, '01:30'))
  assert.equal(late.window.clipped, true)
  assert.equal(late.curve.at(-1)[0], minute(1, '01:59'))
  const past = cast(entries, at(1, '02:30'))
  assert.equal(past.past, true)
  assert.equal(past.morning.at, minute(1, '12:30'))
  const asleep = cast([...entries, log('sleep', 'timed', at(0, '23:30'))], at(1, '03:00'))
  assert.equal(asleep.asleep, true)
  assert.equal(asleep.window, null)
  assert.equal(asleep.morning.at, minute(1, '09:30'))
})

test('thresholds and forced conditions', () => {
  const entries = [night9(), coffee('09:00'), meal('09:00')]
  assert.equal(cast(entries, at(0, '11:30'), { config: { ...FORECAST, windowDrop: 10 } }).marks, 2)
  assert.equal(cast(entries, at(0, '11:30'), { force: [false, null, null] }).marks, 0)
  assert.equal(cast(entries, at(0, '11:30'), { force: [true, true, true] }).marks, 3)
})

test('nothing logged at all', () => {
  for (const time of ['04:00', '09:00', '14:00', '23:30']) cast([], at(0, time))
})

const sum = (lines) => lines.reduce((s, l) => s + l.points, 0)
const allWhys = (f) => [f.window?.why, f.window?.stop?.why, ...f.troughs.map((t) => t.why)].filter(Boolean)

test('every breakdown adds up to the change on its card', () => {
  const day = [night9(), coffee('08:30'), meal('09:00', 'average'), log('work', 'timed', at(0, '09:30'), at(0, '12:30')), log('distraction', 'timed', at(0, '12:30'), at(0, '14:00')),
    coffee('14:10'), meal('14:20', 'big'), log('exercise', 'sized', at(0, '15:00'), null, { size: 'average' }), log('distraction', 'timed', at(0, '18:00'))]
  for (let h = 9; h < 26; h++) {
    const f = cast(day, at(0, `${h}:10`))
    for (const w of allWhys(f)) assert.equal(sum(w.lines), w.net)
    assert.equal(f.window.why.net, powerAt(f, f.window.why.to) - f.power)
    if (f.window.warn && f.window.kind === 'down') assert.equal(f.window.why.net, -f.window.drop)
    if (f.window.stop?.kind === 'up') assert.equal(f.window.stop.why.net, f.window.stop.to - f.power)
    f.troughs.forEach((t) => assert.equal(t.why.net, -t.drop))
    assert.equal(f.morning.why.start.peak + sum(f.morning.why.lines), f.morning.power)
  }
})

test('the breakdown names what moves Power, strongest first', () => {
  const f = cast([night9(), meal('12:00', 'average'), coffee('19:00'), meal('20:30', 'big')], at(0, '20:45'))
  const [a, b] = f.window.why.lines
  assert.equal(a.id, 'clock')
  assert.equal(b.name, 'Coffee wearing off')
  assert.equal(b.at, minute(0, '22:00'))
  assert.ok(Math.abs(a.points) >= Math.abs(b.points))
  const d = cast([night9(), meal('10:00'), log('distraction', 'timed', at(0, '10:00'))], at(0, '11:00'))
  assert.equal(d.window.why.lines[0].name, 'Distraction piling up')
  assert.equal(d.window.stop.why.lines[0].name, 'Distraction draining')
  assert.ok(d.window.stop.why.lines[0].points > 0)
  assert.deepEqual(cast([night9(), meal('12:00')], at(0, '12:30')).window.why.lines, [])
})
