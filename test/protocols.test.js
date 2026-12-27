import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultPlans } from '../src/output.js'
import {
  activeViews, blankCondition, defaultProtocol, evaluateProtocols, groupSummary, hasNotifyStep, protocolError, resolveStep, stepCount, stepLabel, stepProgress, testGroup,
} from '../src/protocols.js'

const at = (time, day = 21) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(2026, 11, day, h, m).getTime()
}
const iso = (time, day) => new Date(at(time, day)).toISOString()
let n = 0
const tap = (actionId, time, extra) => ({ id: `e${++n}`, actionId, type: 'tap', start: iso(time), end: null, createdAt: iso(time), ...extra })
const timed = (actionId, from, to, extra) => ({ id: `e${++n}`, actionId, type: 'timed', start: iso(from), end: to && iso(to), createdAt: iso(from), ...extra })
const out = (actionId, time, quantity = 1, planId = 'freelance') => ({ id: `e${++n}`, kind: 'output', planId, actionId, type: 'counted', quantity, start: iso(time), end: null, createdAt: iso(time), voided: false })

const freelance = defaultPlans()[0]
const other = {
  id: 'study', title: 'Study', weightMode: 'equal', deletedAt: null,
  actions: [{ id: 'read', emoji: '📚', name: 'Read a chapter', type: 'counted', min: 0, avg: 1, max: 2 }, { id: 'drill', emoji: '🧮', name: 'Drill', type: 'timed', stackMins: 30, min: 0, avg: 1, max: 2 }],
}
const ctxAt = (time, extra = {}) => ({
  now: at(time), livePower: 25, avgPower: 40, baseline: 50, actionScore: 0, effects: new Set(['sleepDebt']),
  entries: [], todayStart: at('07:00'), plan: freelance, actionsById: new Map(), ...extra,
})
const fix = (changes = {}) => ({ ...defaultProtocol(), on: true, ...changes })
const instance = (time, extra) => ({ id: 1, protocolId: 'short-sleep-fix', activatedAt: iso(time), how: 'trigger', fired: [], status: 'active', snoozeUntil: null, ...extra })
const run = (protocols, instances, ctx) => evaluateProtocols({ protocols, instances, ctx })

test('the default template is off, valid and reads as the spec says', () => {
  const p = defaultProtocol()
  assert.equal(p.on, false)
  assert.equal(protocolError(p), null)
  assert.equal(groupSummary(p.trigger), 'Power below 30 · Sleep debt')
  assert.equal(groupSummary(p.exit), 'Power above 50 or All steps done')
  const steps = stepProgress(p, instance('08:00'), ctxAt('08:30'))
  assert.deepEqual(steps.map((s) => s.label), ['☕ Coffee ×1', '💤 Nap 20 min', '✉️ Send cover letters ×1'])
  assert.equal(stepCount(steps).label, '1/3')
})

test('All needs every trigger, Any needs one, Specific only the marked one', () => {
  const both = ctxAt('08:00')
  const powerOnly = ctxAt('08:00', { effects: new Set() })
  const neither = ctxAt('08:00', { livePower: 60, effects: new Set() })
  const p = fix()
  assert.equal(testGroup(p.trigger, both).ok, true)
  assert.equal(testGroup(p.trigger, powerOnly).ok, false)
  const any = { ...p.trigger, logic: 'any' }
  assert.equal(testGroup(any, powerOnly).ok, true)
  assert.deepEqual(testGroup(any, powerOnly).fired, ['Power below 30'])
  assert.equal(testGroup(any, neither).ok, false)
  const specific = { ...p.trigger, logic: 'specific', specific: 'sleep-debt' }
  assert.equal(testGroup(specific, powerOnly).ok, false)
  assert.equal(testGroup(specific, ctxAt('08:00', { livePower: 90 })).ok, true)
})

test('an idle protocol activates when its trigger holds, and only when switched on', () => {
  assert.deepEqual(run([fix({ on: false })], [], ctxAt('08:00')).changes, [])
  const { changes, views } = run([fix()], [], ctxAt('08:00'))
  assert.equal(views[0].state, 'armed')
  assert.equal(changes.length, 1)
  assert.equal(changes[0].type, 'activate')
  assert.deepEqual(changes[0].fired, ['Power below 30', 'Sleep debt'])
  assert.deepEqual(run([fix()], [], ctxAt('08:00', { livePower: 40 })).changes, [])
})

test('only entries after activation count, and the card moves on', () => {
  const p = fix()
  const before = tap('coffee', '07:50')
  let steps = stepProgress(p, instance('08:00'), ctxAt('08:10', { entries: [before] }))
  assert.equal(steps[0].done, false)
  steps = stepProgress(p, instance('08:00'), ctxAt('08:10', { entries: [before, tap('coffee', '08:05')] }))
  assert.equal(steps[0].done, true)
  assert.equal(stepCount(steps).label, '2/3')
})

test('a 15 min nap does not complete "Nap 20 min", a 20 min nap does, and naps add up', () => {
  const p = fix()
  const check = (entries, time = '12:00') => stepProgress(p, instance('08:00'), ctxAt(time, { entries }))[1]
  assert.equal(check([timed('nap', '09:00', '09:15')]).done, false)
  assert.equal(check([timed('nap', '09:00', '09:15')]).have, 15)
  assert.equal(check([timed('nap', '09:00', '09:20')]).done, true)
  assert.equal(check([timed('nap', '09:00', '09:10'), timed('nap', '10:00', '10:10')]).done, true)
  // A running nap counts live.
  assert.equal(check([timed('nap', '11:30', null)], '11:45').done, false)
  assert.equal(check([timed('nap', '11:30', null)], '11:50').done, true)
})

test('steps complete out of order; the next one is the first undone', () => {
  const steps = stepProgress(fix(), instance('08:00'), ctxAt('09:00', { entries: [tap('coffee', '08:10'), out('cover-letters', '08:20')] }))
  assert.deepEqual(steps.map((s) => s.done), [true, false, true])
  assert.equal(stepCount(steps).label, '2/3')
})

test('one entry fills one step; the same action in two steps fills them in list order', () => {
  const p = fix({ steps: [defaultProtocol().steps[0], { ...defaultProtocol().steps[0], id: 'coffee-2', amount: 2 }] })
  const one = stepProgress(p, instance('08:00'), ctxAt('09:00', { entries: [tap('coffee', '08:10')] }))
  assert.deepEqual(one.map((s) => [s.done, s.have]), [[true, 1], [false, 0]])
  const three = stepProgress(p, instance('08:00'), ctxAt('09:00', { entries: [tap('coffee', '08:10'), tap('coffee', '08:20'), tap('coffee', '08:30')] }))
  assert.deepEqual(three.map((s) => s.done), [true, true])
})

test('deleting an entry unchecks its step; voided entries never count', () => {
  const coffee = tap('coffee', '08:10')
  assert.equal(stepProgress(fix(), instance('08:00'), ctxAt('09:00', { entries: [coffee] }))[0].done, true)
  assert.equal(stepProgress(fix(), instance('08:00'), ctxAt('09:00', { entries: [] }))[0].done, false)
  const voided = { ...out('cover-letters', '08:20'), voided: true }
  assert.equal(stepProgress(fix(), instance('08:00'), ctxAt('09:00', { entries: [voided] }))[2].done, false)
})

test('sized steps take that size or bigger', () => {
  const p = fix({ steps: [{ id: 'm', kind: 'power', actionId: 'meal', emoji: '🍽️', name: 'Meal', type: 'sized', size: 'average' }] })
  const meal = (size) => ({ ...tap('meal', '08:30'), type: 'sized', size })
  assert.equal(stepLabel(resolveStep(p.steps[0], ctxAt('09:00'))), '🍽️ Meal · Average')
  assert.equal(stepProgress(p, instance('08:00'), ctxAt('09:00', { entries: [meal('low')] }))[0].done, false)
  assert.equal(stepProgress(p, instance('08:00'), ctxAt('09:00', { entries: [meal('big')] }))[0].done, true)
})

test('output steps: default action, any output action under other plans, and per-plan variants', () => {
  const step = defaultProtocol().steps[2]
  const study = ctxAt('09:00', { plan: other })
  assert.equal(stepLabel(resolveStep(step, study)), '🎯 Any output action ×1')
  const p = fix()
  assert.equal(stepProgress(p, instance('08:00'), { ...study, entries: [out('read', '08:30', 1, 'study')] })[2].done, true)
  // A time based output counts its full blocks.
  const drill = (to) => ({ ...timed('drill', '08:30', to), kind: 'output', planId: 'study', voided: false })
  assert.equal(stepProgress(p, instance('08:00'), { ...study, entries: [drill('08:50')] })[2].done, false)
  assert.equal(stepProgress(p, instance('08:00'), { ...study, entries: [drill('09:00')] })[2].done, true)
  // A variant overrides "any".
  const varied = fix({ steps: [{ ...step, variants: { study: { actionId: 'drill', amount: 45 } } }] })
  assert.equal(stepLabel(resolveStep(varied.steps[0], study)), '🧮 Drill 45 min')
  assert.equal(stepProgress(varied, instance('08:00'), { ...study, entries: [out('read', '08:30', 1, 'study')] })[0].done, false)
  // Back under Freelance, the default action is used again.
  assert.equal(stepLabel(resolveStep(varied.steps[0], ctxAt('09:00'))), '✉️ Send cover letters ×1')
})

test('exits when Power is back above 50 or all steps are done', () => {
  const p = fix()
  const open = [instance('08:00')]
  assert.deepEqual(run([p], open, ctxAt('09:00')).changes, [])
  const back = run([p], open, ctxAt('09:00', { livePower: 55 })).changes
  assert.equal(back[0].type, 'exit')
  assert.equal(back[0].reason, 'Power above 50')
  const entries = [tap('coffee', '08:10'), timed('nap', '08:20', '08:40'), out('cover-letters', '08:50')]
  assert.equal(run([p], open, ctxAt('09:00', { entries })).changes[0].reason, 'All steps done')
})

test('re-arm: after an exit it waits until the trigger has been false once', () => {
  const p = fix()
  const exited = [{ ...instance('08:00'), status: 'exited', exitedAt: iso('09:00'), rearmedAt: null }]
  // Trigger still true: nothing happens.
  let r = run([p], exited, ctxAt('09:05'))
  assert.equal(r.views[0].state, 'exited')
  assert.deepEqual(r.changes, [])
  // Trigger false: re-arms.
  r = run([p], exited, ctxAt('09:10', { livePower: 40 }))
  assert.equal(r.changes[0].type, 'rearm')
  // Once re-armed, the next time it holds it fires.
  const rearmed = [{ ...exited[0], rearmedAt: iso('09:10') }]
  assert.equal(run([p], rearmed, ctxAt('10:00')).changes[0].type, 'activate')
})

test('snooze: hides, then comes back with its progress if the trigger still holds, otherwise exits', () => {
  const p = fix()
  const snoozed = [instance('08:00', { status: 'snoozed', snoozeUntil: iso('09:00') })]
  assert.deepEqual(run([p], snoozed, ctxAt('08:30')).changes, [])
  assert.equal(activeViews(run([p], snoozed, ctxAt('08:30')).views).length, 0)
  assert.equal(run([p], snoozed, ctxAt('09:00')).changes[0].type, 'resume')
  const gone = run([p], snoozed, ctxAt('09:00', { effects: new Set() })).changes[0]
  assert.equal(gone.type, 'exit')
  // Progress is derived from the log, so it's still there after resuming.
  const coffee = tap('coffee', '08:10')
  assert.equal(stepProgress(p, snoozed[0], ctxAt('09:00', { entries: [coffee] }))[0].done, true)
  // A manual start comes back whatever the trigger says.
  const manual = [{ ...snoozed[0], how: 'manual' }]
  assert.equal(run([p], manual, ctxAt('09:00', { effects: new Set() })).changes[0].type, 'resume')
})

test('switching off ends the active instance', () => {
  const r = run([fix({ on: false })], [instance('08:00')], ctxAt('08:30'))
  assert.equal(r.changes[0].type, 'exit')
  assert.equal(r.changes[0].reason, 'Turned off')
})

test('several active: the most recent first', () => {
  const second = { ...fix(), id: 'second' }
  const views = run([fix(), second], [instance('08:00'), { ...instance('08:30'), id: 2, protocolId: 'second' }], ctxAt('09:00')).views
  assert.deepEqual(activeViews(views).map((v) => v.protocol.id), ['second', 'short-sleep-fix'])
})

test('other condition types', () => {
  const ctx = ctxAt('23:00', {
    actionScore: 120, avgPower: 40,
    entries: [timed('distraction', '19:00', '21:30'), timed('distraction', '22:10', null), tap('coffee', '08:00'), tap('coffee', '12:00'), tap('coffee', '15:00'), tap('coffee', '06:00')],
  })
  const ok = (type, extra) => testGroup({ logic: 'all', conditions: [blankCondition(type, extra)] }, ctx).ok
  assert.equal(ok('actionScore'), true) // above 100%
  assert.equal(ok('overwork'), true)
  assert.equal(ok('vsBaseline'), true) // 25 is 25 below 50
  assert.equal(ok('vsBaseline', { value: 30 }), false)
  assert.equal(ok('actionTime', { actionId: 'distraction' }), true) // 2h30 + 50m running
  assert.equal(ok('actionTime', { actionId: 'distraction', value: 201 }), false)
  assert.equal(ok('actionCount', { actionId: 'coffee' }), true) // 3 today; the 06:00 one was before today started
  assert.equal(ok('actionCount', { actionId: 'coffee', value: 4 }), false)
  assert.equal(ok('timer', { actionId: 'distraction' }), true) // running 50 min
  assert.equal(ok('timer', { actionId: 'distraction', value: 60 }), false)
  assert.equal(ok('timeOfDay'), true) // 22:00 to 02:00
  assert.equal(ok('timeOfDay', { from: 8 * 60, to: 22 * 60 }), false)
  assert.equal(ok('effect', { value: false }), false)
})

test('time since activation exit', () => {
  const p = fix({ exit: { logic: 'any', conditions: [blankCondition('elapsed')] } })
  assert.deepEqual(run([p], [instance('08:00')], ctxAt('10:59')).changes, [])
  assert.equal(run([p], [instance('08:00')], ctxAt('11:00')).changes[0].reason, '3h after activation')
})

test('editor checks', () => {
  assert.equal(protocolError({ ...defaultProtocol(), title: ' ' }), 'Give it a title.')
  assert.equal(protocolError({ ...defaultProtocol(), steps: [] }), 'Add at least one step.')
  assert.equal(protocolError({ ...defaultProtocol(), exit: { logic: 'any', conditions: [] } }), 'Add at least one exit condition.')
  const p = defaultProtocol()
  assert.equal(protocolError({ ...p, trigger: { ...p.trigger, logic: 'specific', specific: null } }), 'Mark the trigger condition that decides.')
  assert.equal(protocolError({ ...p, trigger: { ...p.trigger, conditions: [blankCondition('timer')] } }), 'Running timer: pick an action.')
})

test('a log made during the current minute counts straight away', () => {
  const coffee = { ...tap('coffee', '08:10'), start: new Date(at('08:10') + 30000).toISOString() }
  assert.equal(stepProgress(fix(), instance('08:00'), ctxAt('08:10', { entries: [coffee] }))[0].done, true)
})

test('a notification step is done once every step before it is', () => {
  const bell = { id: 'bell', kind: 'notify', actionId: '', type: null, amount: 1 }
  const p = fix({ steps: [bell, defaultProtocol().steps[0], { ...bell, id: 'bell2' }] })
  assert.equal(protocolError(p), null)
  const before = stepProgress(p, instance('08:00'), ctxAt('08:30'))
  assert.deepEqual(before.map((s) => s.done), [true, false, false])
  assert.equal(before[0].label, '🔔 Custom notification')
  assert.equal(stepCount(before).label, '2/3')
  const after = stepProgress(p, instance('08:00'), ctxAt('08:30', { entries: [tap('coffee', '08:10')] }))
  assert.deepEqual(after.map((s) => s.done), [true, true, true])
  assert.equal(hasNotifyStep(p), true)
  assert.equal(hasNotifyStep(defaultProtocol()), false)
})

test('a custom effect works as a condition and keeps its name', () => {
  const c = { id: 'c', type: 'effect', effect: 'fx:ache', effectName: 'Headache', value: true }
  const group = { logic: 'all', specific: null, conditions: [c] }
  const ctx = ctxAt('08:00', { effects: new Set(['fx:ache']), effectNames: new Map([['fx:ache', 'Migraine']]) })
  assert.deepEqual(testGroup(group, ctx).fired, ['Migraine'])
  assert.equal(testGroup(group, ctxAt('08:00')).ok, false)
  assert.equal(groupSummary(group, ctxAt('08:00')), 'Headache')
})
