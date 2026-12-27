// Protocols: a suggested sequence of power and output actions for a situation. Only instances are stored
// (when one started, snoozed or ended). Which steps are done is always worked out from the log, so
// editing or deleting an entry can uncheck a step.

import { EFFECTS } from './engine.js'
import { sizeLabel, span } from './format.js'
import { minutesOf } from './output.js'

const MINUTE = 60000
const HOUR = 60 * MINUTE
const ms = (iso) => Date.parse(iso)
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1)

// ---------- Conditions ----------
// Each type says which form fields it needs, how to read it from the context and how it reads in a sentence.
// To add one: give it a label, its fields, a test and a summary.

const OPS = {
  compare: [['below', 'below'], ['above', 'above']],
  amount: [['atLeast', 'at least'], ['below', 'under']],
}
const compare = (op, a, b) => (op === 'above' ? a > b : op === 'below' ? a < b : op === 'atLeast' ? a >= b : false)

/** Logged by now: anything in the current minute counts, like the Action Score. */
const logged = (e, ctx) => !e.voided && ms(e.start) < ctx.now + MINUTE

/** Entries that count for "today": the current output day, not voided. */
const todays = (ctx, actionId) => ctx.entries.filter((e) => e.actionId === actionId && logged(e, ctx) && ms(e.start) >= ctx.todayStart)

/** An effect's name, shipped or custom. `effectName` was stored with the condition, in case it's gone. */
const effectName = (c, ctx) => EFFECTS[c.effect]?.name ?? ctx?.effectNames?.get(c.effect) ?? c.effectName ?? 'Effect'
const actionName = (c, ctx) => {
  const a = ctx?.actionsById?.get(c.actionId)
  return a?.name ?? c.actionName ?? 'An action'
}
const score = (key, name, unit = '') => ({
  fields: 'compare',
  ops: OPS.compare,
  unit,
  test: (c, ctx) => {
    const v = ctx[key]
    return { ok: v != null && compare(c.op, v, c.value), now: v == null ? `${name} —` : `${name} ${Math.round(v)}${unit}` }
  },
  summary: (c) => `${name} ${c.op} ${c.value}${unit}`,
})

export const CONDITION_TYPES = {
  livePower: { label: 'Live Power', trigger: true, exit: true, ...score('livePower', 'Power'), blank: { op: 'below', value: 30 } },
  avgPower: { label: 'Avg Power (today)', trigger: true, exit: true, ...score('avgPower', 'Avg Power'), blank: { op: 'below', value: 40 } },
  baseline: { label: 'Power baseline', trigger: true, exit: true, ...score('baseline', 'Baseline'), blank: { op: 'below', value: 50 } },
  vsBaseline: {
    label: 'Power vs baseline', trigger: true, fields: 'gap', ops: OPS.compare, blank: { op: 'below', value: 20 },
    test: (c, ctx) => {
      const gap = ctx.livePower - ctx.baseline
      return { ok: c.op === 'below' ? -gap >= c.value : gap >= c.value, now: `Power ${gap >= 0 ? '+' : '−'}${Math.abs(Math.round(gap))} vs baseline` }
    },
    summary: (c) => `Power ${c.value}+ ${c.op} baseline`,
  },
  actionScore: { label: 'Action Score', trigger: true, exit: true, ...score('actionScore', 'Action Score', '%'), blank: { op: 'above', value: 100 } },
  overwork: {
    label: 'Overwork', trigger: true, fields: 'flag', blank: { value: true },
    test: (c, ctx) => {
      const over = ctx.actionScore != null && ctx.actionScore > ctx.avgPower
      return { ok: over === c.value, now: over ? 'Overwork' : 'No overwork' }
    },
    summary: (c) => (c.value ? 'Overwork' : 'No overwork'),
  },
  effect: {
    label: 'Status effect', trigger: true, exit: true, fields: 'effect', blank: { effect: 'sleepDebt', value: true },
    test: (c, ctx) => {
      const here = ctx.effects.has(c.effect)
      return { ok: here === c.value, now: `${effectName(c, ctx)}: ${here ? 'yes' : 'no'}` }
    },
    summary: (c, ctx) => {
      const name = effectName(c, ctx)
      return c.value ? name : `No ${lower(name)}`
    },
  },
  actionTime: {
    label: 'Action time today', trigger: true, fields: 'action', timedOnly: true, ops: OPS.amount, unit: 'min', blank: { op: 'atLeast', value: 180 },
    test: (c, ctx) => {
      const mins = todays(ctx, c.actionId).reduce((s, e) => s + (e.type === 'timed' ? minutesOf(e, ctx.now) : 0), 0)
      return { ok: compare(c.op, mins, c.value), now: `${actionName(c, ctx)} ${mins ? span(mins) : '0m'} today` }
    },
    summary: (c, ctx) => (c.op === 'below' ? `${actionName(c, ctx)} under ${span(c.value)} today` : `${actionName(c, ctx)} ${span(c.value)}+ today`),
  },
  actionCount: {
    label: 'Action count today', trigger: true, fields: 'action', ops: OPS.amount, blank: { op: 'atLeast', value: 3 },
    test: (c, ctx) => {
      const n = todays(ctx, c.actionId).reduce((s, e) => s + (e.type === 'counted' ? e.quantity ?? 0 : 1), 0)
      return { ok: compare(c.op, n, c.value), now: `${actionName(c, ctx)} ×${n} today` }
    },
    summary: (c, ctx) => (c.op === 'below' ? `${actionName(c, ctx)} under ${c.value} today` : `${actionName(c, ctx)} ${c.value}+ today`),
  },
  timer: {
    label: 'Running timer', trigger: true, fields: 'action', timedOnly: true, ops: OPS.amount, unit: 'min', blank: { op: 'atLeast', value: 45 },
    test: (c, ctx) => {
      const running = ctx.entries.find((e) => e.actionId === c.actionId && e.type === 'timed' && e.end === null && logged(e, ctx))
      const mins = running ? minutesOf(running, ctx.now) : null
      return { ok: mins !== null && compare(c.op, mins, c.value), now: mins === null ? `${actionName(c, ctx)} not running` : `${actionName(c, ctx)} running ${span(mins)}` }
    },
    summary: (c, ctx) => `${actionName(c, ctx)} timer ${c.op === 'below' ? 'under' : 'over'} ${c.value} min`,
  },
  timeOfDay: {
    label: 'Time of day', trigger: true, fields: 'time', blank: { from: 22 * 60, to: 2 * 60 },
    test: (c, ctx) => {
      const d = new Date(ctx.now)
      const m = d.getHours() * 60 + d.getMinutes()
      const ok = c.from === c.to || (c.from < c.to ? m >= c.from && m < c.to : m >= c.from || m < c.to)
      return { ok, now: clockOf(m) }
    },
    summary: (c) => `Between ${clockOf(c.from)} and ${clockOf(c.to)}`,
  },
  elapsed: {
    label: 'Time since activation', exit: true, fields: 'hours', blank: { value: 3 },
    test: (c, ctx) => {
      if (!ctx.instance) return { ok: false, now: 'not active' }
      const mins = Math.floor((ctx.now - ms(ctx.instance.activatedAt)) / MINUTE)
      return { ok: mins >= c.value * 60, now: `${span(Math.max(0, mins))} since activation` }
    },
    summary: (c) => `${hoursLabel(c.value)} after activation`,
  },
  allSteps: {
    label: 'All steps done', exit: true, fields: 'none', blank: {},
    test: (c, ctx) => {
      if (!ctx.steps) return { ok: false, now: 'not active' }
      const done = ctx.steps.filter((s) => s.done).length
      return { ok: ctx.steps.length > 0 && done === ctx.steps.length, now: `${done}/${ctx.steps.length} done` }
    },
    summary: () => 'All steps done',
  },
}

const clockOf = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const hoursLabel = (h) => (h < 1 ? `${Math.round(h * 60)} min` : span(Math.round(h * 60)))

export const TRIGGER_TYPES = Object.keys(CONDITION_TYPES).filter((k) => CONDITION_TYPES[k].trigger)
export const EXIT_TYPES = Object.keys(CONDITION_TYPES).filter((k) => CONDITION_TYPES[k].exit)
export const LOGIC = [['any', 'Any'], ['all', 'All'], ['specific', 'Specific']]

let made = 0
export const newConditionId = () => `c${Date.now().toString(36)}${(made++).toString(36)}`

/** A fresh condition of a type, with sensible starting values. */
export const blankCondition = (type, extra = {}) => ({ id: newConditionId(), type, ...structuredClone(CONDITION_TYPES[type].blank), ...extra })

export const conditionSummary = (c, ctx) => CONDITION_TYPES[c.type]?.summary(c, ctx) ?? 'Unknown condition'

/** One condition right now: `{ ok, now }`, `now` being what it reads. */
export function testCondition(c, ctx) {
  const type = CONDITION_TYPES[c.type]
  if (!type) return { ok: false, now: 'unknown' }
  return type.test(c, ctx)
}

/** A group of conditions under its logic: every condition's result, the overall result and which ones decided it. */
export function testGroup(group, ctx) {
  const results = group.conditions.map((c) => ({ condition: c, ...testCondition(c, ctx), summary: conditionSummary(c, ctx) }))
  const deciding = group.logic === 'specific' ? results.filter((r) => r.condition.id === group.specific).slice(0, 1) : results
  const ok = deciding.length > 0 && (group.logic === 'any' ? deciding.some((r) => r.ok) : deciding.every((r) => r.ok))
  return { results, ok, fired: ok ? deciding.filter((r) => r.ok).map((r) => r.summary) : [] }
}

/** "Power below 30 · Sleep debt", for the library. */
export function groupSummary(group, ctx) {
  const list = group.logic === 'specific' ? group.conditions.filter((c) => c.id === group.specific) : group.conditions
  return list.map((c) => conditionSummary(c, ctx)).join(group.logic === 'any' ? ' or ' : ' · ')
}

/** What's wrong with a condition, or null. */
export function conditionError(c) {
  const type = CONDITION_TYPES[c.type]
  if (!type) return 'Pick a condition type.'
  const n = Number(c.value)
  if (['compare', 'gap'].includes(type.fields) && !(Number.isFinite(n) && n >= 0)) return `${type.label}: enter a number.`
  if (type.fields === 'action') {
    if (!c.actionId) return `${type.label}: pick an action.`
    if (!(Number.isInteger(n) && n >= 0)) return `${type.label}: enter a whole number.`
  }
  if (type.fields === 'hours' && !(Number.isFinite(n) && n > 0)) return 'Time since activation: enter hours above 0.'
  if (type.fields === 'time' && !(Number.isInteger(c.from) && Number.isInteger(c.to))) return 'Time of day: set both times.'
  return null
}

// ---------- Steps ----------

const SIZE_RANK = { low: 0, small: 0, average: 1, big: 2 }

/**
 * What a step asks for right now. An output step uses, in order: the variant for the active plan, the
 * default action if the active plan has it, or else any output action from the active plan.
 */
export function resolveStep(step, ctx) {
  if (step.kind === 'notify') return { mode: 'notify', emoji: '🔔', name: 'Custom notification', type: 'notify', amount: 1 }
  if (step.kind === 'power') {
    const a = ctx.actionsById?.get(step.actionId)
    return { mode: 'power', actionId: step.actionId, emoji: a?.emoji ?? step.emoji, name: a?.name ?? step.name, type: step.type, amount: step.amount, size: step.size }
  }
  const plan = ctx.plan
  const inPlan = (id) => plan?.actions.find((a) => a.id === id)
  const variant = plan && step.variants?.[plan.id]
  const picked = variant && inPlan(variant.actionId)
  if (picked) return { mode: 'action', actionId: picked.id, emoji: picked.emoji, name: picked.name, type: picked.type, amount: variant.amount }
  const own = inPlan(step.actionId)
  if (own) return { mode: 'action', actionId: own.id, emoji: own.emoji, name: own.name, type: own.type, amount: step.amount }
  return { mode: 'any', emoji: '🎯', name: 'Any output action', type: 'counted', amount: step.type === 'counted' ? step.amount : 1 }
}

/** "☕ Coffee ×1", "🍽️ Meal · Small", "💤 Nap 20 min", "🎯 Any output action ×1". */
export function stepLabel(r) {
  if (r.type === 'notify') return `${r.emoji} ${r.name}`
  if (r.type === 'sized') return `${r.emoji} ${r.name} · ${sizeLabel(r.size)}`
  if (r.type === 'timed') return `${r.emoji} ${r.name} ${r.amount} min`
  return `${r.emoji} ${r.name} ×${r.amount}`
}

const needOf = (r) => (r.type === 'sized' ? 1 : r.amount)

/** How much `e` adds to a step, or null if it doesn't fit it. */
function amountFor(r, e, ctx) {
  if (r.mode === 'notify') return null
  if (r.mode === 'power') {
    if (e.kind === 'output' || e.actionId !== r.actionId) return null
    if (r.type === 'timed') return minutesOf(e, ctx.now)
    if (r.type === 'sized') return (SIZE_RANK[e.size] ?? -1) >= (SIZE_RANK[r.size] ?? 0) ? 1 : null
    return 1
  }
  if (e.kind !== 'output') return null
  if (r.mode === 'action') {
    if (e.actionId !== r.actionId) return null
    return r.type === 'timed' ? minutesOf(e, ctx.now) : e.quantity ?? 0
  }
  // Any output action: counted in stacks. A time based one counts its full blocks, like the Action Score.
  if (!ctx.plan || e.planId !== ctx.plan.id) return null
  if (e.type !== 'timed') return e.quantity ?? 0
  const a = ctx.plan.actions.find((x) => x.id === e.actionId)
  return Math.floor(minutesOf(e, ctx.now) / (a?.stackMins || 30))
}

/**
 * Each step's progress for an instance. Only entries started after activation count. An entry fills
 * one step: the first one in the list that it fits and that isn't done yet. Quantities add up.
 */
export function stepProgress(protocol, instance, ctx) {
  const since = ms(instance.activatedAt)
  const steps = protocol.steps.map((step) => {
    const r = resolveStep(step, ctx)
    return { step, r, label: stepLabel(r), need: needOf(r), have: 0, done: false }
  })
  const entries = ctx.entries
    .filter((e) => logged(e, ctx) && ms(e.start) >= since)
    .sort((a, b) => ms(a.start) - ms(b.start) || ms(a.createdAt) - ms(b.createdAt))
  for (const e of entries) {
    for (const s of steps) {
      if (s.done) continue
      const add = amountFor(s.r, e, ctx)
      if (add === null) continue
      s.have += add
      s.done = s.have >= s.need
      break
    }
  }
  for (const [i, s] of steps.entries()) {
    // A notification has nothing to log: it goes out, and counts as done, once every step before it is.
    if (s.r.mode === 'notify') {
      s.done = steps.slice(0, i).every((x) => x.done)
      s.have = s.done ? 1 : 0
    } else s.have = Math.min(s.have, s.need)
  }
  return steps
}

/** What's wrong with a step, or null. */
export function stepError(step) {
  if (step.kind === 'notify') return null
  if (!step.actionId) return 'Pick an action for every step.'
  if (step.type === 'sized') return step.size ? null : 'Pick a size.'
  const n = Number(step.amount)
  if (!(Number.isInteger(n) && n >= 1)) return step.type === 'timed' ? 'Minutes must be a whole number above 0.' : 'Quantity must be at least 1.'
  for (const v of Object.values(step.variants ?? {})) {
    const k = Number(v.amount)
    if (!(Number.isInteger(k) && k >= 1)) return 'Every plan variant needs a quantity of at least 1.'
  }
  return null
}

/** Protocols a custom notification can be wired to. */
export const hasNotifyStep = (p) => p.steps.some((s) => s.kind === 'notify')

/** The first problem in a protocol, or null. */
export function protocolError(p) {
  if (!p.title.trim()) return 'Give it a title.'
  for (const [name, group] of [['trigger', p.trigger], ['exit', p.exit]]) {
    if (!group.conditions.length) return `Add at least one ${name} condition.`
    if (group.logic === 'specific' && !group.conditions.some((c) => c.id === group.specific)) return `Mark the ${name} condition that decides.`
    for (const c of group.conditions) {
      const problem = conditionError(c)
      if (problem) return problem
    }
  }
  if (!p.steps.length) return 'Add at least one step.'
  for (const s of p.steps) {
    const problem = stepError(s)
    if (problem) return problem
  }
  return null
}

// ---------- Engine ----------

/**
 * Where every protocol stands at `ctx.now`, and the changes to store: activations, exits, snoozes ending
 * and re-arming. Pure: the app applies `changes` and runs this again.
 *
 * ctx: { now, livePower, avgPower, baseline, actionScore (null on a rest day), effects (Set of kinds),
 *        entries, todayStart, plan (active goal plan or null), actionsById }
 * instances: [{ id, protocolId, activatedAt, how, fired, status, snoozeUntil, exitedAt, reason, rearmedAt }]
 */
export function evaluateProtocols({ protocols, instances, ctx }) {
  const at = new Date(ctx.now).toISOString()
  const views = []
  const changes = []
  for (const p of protocols) {
    const mine = instances.filter((i) => i.protocolId === p.id).sort((a, b) => a.id - b.id)
    const open = mine.findLast((i) => i.status !== 'exited') ?? null
    const last = mine.at(-1) ?? null
    const trigger = testGroup(p.trigger, ctx)
    const steps = open ? stepProgress(p, open, ctx) : null
    const exit = testGroup(p.exit, { ...ctx, instance: open, steps })
    let state
    if (open) {
      state = open.status
      if (!p.on) changes.push({ type: 'exit', id: open.id, at, reason: 'Turned off' })
      else if (exit.ok) changes.push({ type: 'exit', id: open.id, at, reason: exit.fired.join(' · ') })
      else if (open.status === 'snoozed' && ctx.now >= ms(open.snoozeUntil)) {
        // A manual start never needed its trigger, so it just comes back.
        if (open.how !== 'trigger' || trigger.ok) changes.push({ type: 'resume', id: open.id, at })
        else changes.push({ type: 'exit', id: open.id, at, reason: 'Snooze ended, trigger no longer holds' })
      }
    } else {
      // Re-arm rule: after an exit, the trigger must be false once before it can fire again.
      const armed = !last || !!last.rearmedAt
      state = !p.on ? 'off' : armed ? 'armed' : 'exited'
      if (p.on && !armed && !trigger.ok) changes.push({ type: 'rearm', id: last.id, at })
      else if (p.on && armed && trigger.ok) changes.push({ type: 'activate', protocolId: p.id, at, fired: trigger.fired })
    }
    views.push({ protocol: p, instance: open, last, state, trigger, exit, steps })
  }
  return { views, changes }
}

/** Active (not snoozed) instances, the most recently activated first. */
export const activeViews = (views) =>
  views.filter((v) => v.instance?.status === 'active').sort((a, b) => ms(b.instance.activatedAt) - ms(a.instance.activatedAt) || b.instance.id - a.instance.id)

/** "3/7": the first undone step and the total. All done shows the total twice. */
export function stepCount(steps) {
  const next = steps.findIndex((s) => !s.done)
  return { next, label: `${next < 0 ? steps.length : next + 1}/${steps.length}` }
}

// ---------- Default template ----------

/** Created on first launch, switched off so protocols stay opt in. */
export const defaultProtocol = () => ({
  id: 'short-sleep-fix',
  title: 'Short sleep fix',
  description: 'Low Power after a short night. Recover first, then do the minimum.',
  on: false,
  order: 0,
  trigger: {
    logic: 'all',
    specific: null,
    conditions: [
      { id: 'power-low', type: 'livePower', op: 'below', value: 30 },
      { id: 'sleep-debt', type: 'effect', effect: 'sleepDebt', value: true },
    ],
  },
  exit: {
    logic: 'any',
    specific: null,
    conditions: [
      { id: 'power-back', type: 'livePower', op: 'above', value: 50 },
      { id: 'all-steps', type: 'allSteps' },
    ],
  },
  steps: [
    { id: 'coffee', kind: 'power', actionId: 'coffee', emoji: '☕', name: 'Coffee', type: 'tap', amount: 1 },
    { id: 'nap', kind: 'power', actionId: 'nap', emoji: '💤', name: 'Nap', type: 'timed', amount: 20 },
    { id: 'letters', kind: 'output', planId: 'freelance', actionId: 'cover-letters', emoji: '✉️', name: 'Send cover letters', type: 'counted', amount: 1, variants: {} },
  ],
})

