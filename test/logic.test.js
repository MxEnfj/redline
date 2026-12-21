import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SCORES, derive, formatDiff } from '../src/scores.js'
import { checkTimes, countUp, dayLabel, duration, firstEmoji, fromInput, toInput } from '../src/format.js'

const at = (...args) => new Date(...args).toISOString()
const scores = (changes) => derive({ ...DEFAULT_SCORES, ...changes })

test('scores match the spec', () => {
  assert.deepEqual(scores({}), { potential: 0, baselineDiff: 0, status: { text: 'Above your Power baseline · act', red: false } })
  assert.equal(formatDiff(scores({ livePower: 70 }).baselineDiff), '(+40%)')
  assert.equal(formatDiff(scores({ livePower: 30 }).baselineDiff), '(-40%)')
  assert.equal(scores({ livePower: 30 }).status.text, 'Below your Power baseline · rest')
  assert.equal(scores({ livePower: 85, baseline: 95 }).status.text, 'Below your Power baseline · act')
  assert.equal(scores({ livePower: 40, baseline: 30 }).status.text, 'Above your Power baseline · rest')
  assert.equal(scores({ avgPower: 40, actionScore: 80 }).potential, 200)
  assert.equal(scores({ avgPower: 40, actionScore: 80 }).status.text, 'Overwork +40')
  assert.equal(scores({ actionScore: 150 }).status.text, 'Redline · Overwork +100')
  assert.equal(scores({ avgPower: 55, actionScore: 100 }).potential, 182)
  assert.equal(scores({ actionScore: null }).potential, null)
  assert.equal(scores({ actionScore: null }).status.red, false)
  assert.equal(scores({ avgPower: 0 }).potential, null)
  assert.equal(formatDiff(scores({ baseline: 0 }).baselineDiff), '')
})

test('durations and timers', () => {
  assert.equal(duration(at(2026, 11, 20, 9, 0, 50), at(2026, 11, 20, 11, 30, 10)), '2h 30m')
  assert.equal(duration(at(2026, 11, 20, 9), at(2026, 11, 20, 10)), '1h')
  assert.equal(duration(at(2026, 11, 20, 9), at(2026, 11, 20, 9, 0, 30)), '<1m')
  const start = at(2026, 11, 1)
  assert.equal(countUp(start, Date.parse(start) + 3661_000), '01:01:01')
  assert.equal(countUp(start, Date.parse(start) + 500 * 3600_000), '99:59:59')
  assert.equal(countUp(start, Date.parse(start) - 5000), '00:00:00')
})

test('day headers', () => {
  const now = new Date(2026, 11, 20, 0, 5).getTime()
  assert.equal(dayLabel(at(2026, 11, 20, 0, 1), now), 'Today')
  assert.equal(dayLabel(at(2026, 11, 19, 23, 59), now), 'Yesterday')
  assert.equal(dayLabel(at(2026, 11, 18, 12), now), 'Fri 18 Dec')
  assert.equal(dayLabel(at(2025, 11, 18, 12), now), 'Thu 18 Dec 2025')
})

test('only the first emoji is kept', () => {
  assert.equal(firstEmoji('a1 💧🚶'), '💧')
  assert.equal(firstEmoji('👩🏽‍💻x'), '👩🏽‍💻')
  assert.equal(firstEmoji('🇪🇸🇫🇷'), '🇪🇸')
  assert.equal(firstEmoji('water 12'), '')
})

test('entry times are checked', () => {
  const now = new Date(2026, 11, 20, 12).getTime()
  const [nine, ten, later] = [at(2026, 11, 20, 9), at(2026, 11, 20, 10), at(2026, 11, 20, 13)]
  assert.equal(checkTimes({ type: 'timed', start: nine, end: ten }, now), null)
  assert.equal(checkTimes({ type: 'timed', start: nine, end: null, wasRunning: true }, now), null)
  assert.match(checkTimes({ type: 'timed', start: nine, end: null }, now), /end time/)
  assert.match(checkTimes({ type: 'timed', start: ten, end: nine }, now), /after start/)
  assert.match(checkTimes({ type: 'timed', start: nine, end: nine }, now), /after start/)
  assert.match(checkTimes({ type: 'timed', start: nine, end: later }, now), /future/)
  assert.match(checkTimes({ type: 'tap', start: later, end: null }, now), /future/)
})

test('an untouched time field keeps its seconds', () => {
  const original = at(2026, 11, 20, 9, 15, 42)
  assert.equal(fromInput(toInput(original), original), original)
  assert.equal(fromInput('2026-12-20T09:16', original), at(2026, 11, 20, 9, 16))
})
