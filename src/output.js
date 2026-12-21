// Action Score engine. Like Power, nothing here is stored: days, scores and gains are all worked out
// from the raw entries plus two timelines, the plan versions (every edit) and the plan switches.
// A past day uses the plans as they stood when it ended, so later edits never reach it.

const MINUTE = 60000
const HOUR = 60 * MINUTE

/** When an output day starts, besides the end of a sleep. */
export const OUTPUT_DAY = {
  midnightFallback: true, // no sleep end logged on a date: the day rolls over at midnight
  holdHours: 20, // still up past midnight: the day holds until this long after waking
}

export const isOutput = (e) => e.kind === 'output'

// ---------- Default plan ----------

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const everyDay = () => WEEKDAYS.map(() => ({ on: true, min: null, avg: null, max: null }))

const action = (id, emoji, name, type, stackMins, min, avg, max) => ({
  id, emoji, name, description: '', type, stackMins, min, avg, max, days: everyDay(), weight: 100 / 3,
})
export const defaultPlans = () => [{
  id: 'freelance', title: 'Freelance', description: '', weightMode: 'equal', deletedAt: null,
  actions: [
    action('cover-letters', '✉️', 'Send cover letters', 'counted', null, 1, 2, 4),
    action('message-client', '💬', 'Message a client', 'counted', null, 0, 1, 1),
    action('personal-brand', '🌟', 'Strengthen my personal brand', 'timed', 30, 0, 1, 3),
  ],
}]

// ---------- Limits, schedule and weights ----------

/** Monday 0 to Sunday 6. */
export const weekdayOf = (ms) => (new Date(ms).getDay() + 6) % 7

/** The action's min, average and max on a weekday, overrides included. */
export function limitsOn(a, weekday) {
  const d = a.days?.[weekday]
  return { min: d?.min ?? a.min, avg: d?.avg ?? a.avg, max: d?.max ?? a.max }
}
const isOn = (a, weekday) => a.days?.[weekday]?.on !== false

/** What's wrong with these limits, or null. */
export function limitsError({ min, avg, max }) {
  if (![min, avg, max].every((v) => Number.isInteger(v) && v >= 0)) return 'Stacks must be whole numbers.'
  if (avg < 1) return 'Average must be at least 1.'
  if (max < 1) return 'Max must be at least 1.'
  if (min > avg) return "Min can't be above average."
  if (avg > max) return "Average can't be above max."
  return null
}

/** The first problem in an action's limits or in any day it's scheduled, or null. */
export function actionError(a) {
  const base = limitsError(a)
  if (base) return base
  if (a.type === 'timed' && !(a.stackMins >= 5 && a.stackMins % 5 === 0)) return 'Stack length goes in steps of 5 min.'
  for (const [i, name] of WEEKDAYS.entries()) {
    const problem = isOn(a, i) && limitsError(limitsOn(a, i))
    if (problem) return `${name}: ${problem}`
  }
  return null
}

const sum = (xs) => xs.reduce((s, x) => s + x, 0)

/** Shares of 100 for `actions`, in order. `weekday` only matters for average overrides. */
export function shares(actions, mode, weekday) {
  const raw = actions.map((a) => (mode === 'average' ? limitsOn(a, weekday).avg : mode === 'custom' ? Math.max(0, a.weight ?? 0) : 1))
  const total = sum(raw)
  return raw.map((r) => (total ? (r / total) * 100 : 100 / actions.length))
}

/** Moves one slider and shares the rest out in proportion, so the total stays 100. */
export function linkWeights(weights, i, value) {
  if (weights.length === 1) return [100]
  const v = Math.min(100, Math.max(0, value))
  const rest = sum(weights) - weights[i]
  return weights.map((w, j) => (j === i ? v : rest > 0 ? (w / rest) * (100 - v) : (100 - v) / (weights.length - 1)))
}

/** Whole numbers for the screen that still add up to 100. */
export function wholeShares(weights) {
  const out = weights.map(Math.floor)
  const order = weights.map((w, i) => [w - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  const left = Math.round(sum(weights)) - sum(out)
  for (let k = 0; k < left; k++) out[order[k % order.length][1]]++
  return out
}

/** A new action joins at an equal share; the others shrink in proportion. */
export function withAction(actions, added) {
  const n = actions.length + 1
  const current = shares(actions, 'custom')
  return [...actions.map((a, i) => ({ ...a, weight: (current[i] * (n - 1)) / n })), { ...added, weight: 100 / n }]
}

// ---------- Output days ----------

const startOfDay = (ms) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}
const nextMidnight = (ms) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
}

/**
 * Output days up to `now`, oldest first: `{ start, end, wake }`. A day starts when a sleep ends. A date
 * with no sleep end starts at midnight instead, except while you're still up or asleep from the day before.
 */
export function outputDays(entries, now, config = OUTPUT_DAY) {
  const sleeps = entries
    .filter((e) => e.actionId === 'sleep' && Date.parse(e.start) <= now)
    .map((e) => ({ s: Date.parse(e.start), e: e.end && Date.parse(e.end) <= now ? Date.parse(e.end) : null }))
  // Waking inside another sleep isn't waking up.
  const wakes = sleeps
    .filter((z) => z.e !== null && !sleeps.some((o) => o !== z && o.s < z.e && (o.e ?? Infinity) > z.e))
    .map((z) => z.e)
    .sort((a, b) => a - b)
  const running = sleeps.filter((z) => z.e === null).map((z) => z.s).sort((a, b) => a - b)[0]
  const upTo = running ?? now
  const first = Math.min(now, ...entries.map((e) => Date.parse(e.start)))

  const starts = [{ at: startOfDay(first), wake: false }, ...[...new Set(wakes)].map((at) => ({ at, wake: true }))]
  if (config.midnightFallback) {
    const wokeOn = new Set(wakes.map(startOfDay))
    for (let m = nextMidnight(first); m <= now; m = nextMidnight(m)) {
      if (wokeOn.has(m)) continue
      if (running !== undefined && m > running) continue // asleep: this date's sleep end is on its way
      const woke = wakes.findLast((w) => w < m)
      const later = wakes.some((w) => w > m)
      if (woke !== undefined && !later && upTo - woke < config.holdHours * HOUR) continue
      starts.push({ at: m, wake: false })
    }
  }
  starts.sort((a, b) => a.at - b.at)
  return starts.map(({ at, wake }, i) => ({ start: at, end: starts[i + 1]?.at ?? Infinity, wake })).filter((d) => d.end > d.start)
}

// ---------- Plans over time ----------

const ms = (iso) => Date.parse(iso)

/** The plans as they stood at the end of a day (or just before `t`). */
export function plansAt(versions, t) {
  return (versions.findLast((v) => ms(v.at) < t) ?? versions[0])?.plans ?? []
}

/**
 * The plan in force on a day. A 'now' switch covers the day it was made in; a 'next' switch waits for the
 * first day that starts after it (a midnight start only has to come after the day it was made in).
 */
export function planIdOn(switches, day) {
  let id = switches[0]?.planId ?? null
  for (const s of switches.slice(1)) {
    const at = ms(s.at)
    if (s.mode === 'next' ? day.start >= at || (!day.wake && day.start > ms(s.after)) : at < day.end) id = s.planId
  }
  return id
}

// ---------- Scoring ----------

const minuteOf = (t) => Math.floor(t / MINUTE)
/** Minutes of a timed entry, counted between the minutes on screen. A running one counts up to now. */
export const minutesOf = (e, now) => Math.max(0, minuteOf(e.end && ms(e.end) <= now ? ms(e.end) : now) - minuteOf(ms(e.start)))

/**
 * Scores one group of entries against one plan. Returns the table behind the score, and per entry its
 * gain in %, how many of its stacks landed past max, and a note when it can't count.
 */
function scorePlan(plan, weekday, entries, now) {
  const actions = plan?.actions ?? []
  const on = actions.filter((a) => isOn(a, weekday))
  const weights = shares(on, plan?.weightMode, weekday)
  const rows = on.map((a, i) => {
    const limits = limitsOn(a, weekday)
    return { action: a, ...limits, weight: weights[i], perStack: weights[i] / limits.avg, done: 0, mins: 0, counted: 0, contribution: 0 }
  })
  const byAction = new Map(rows.map((r) => [r.action.id, r]))
  const gains = {}
  const climbs = [] // [when, how much], for the history chart
  // In the order they were completed: a timed session counts when it ends.
  const doneAt = (e) => (e.type === 'timed' ? (e.end ? ms(e.end) : Infinity) : ms(e.start))
  const sorted = [...entries].sort((a, b) => doneAt(a) - doneAt(b) || ms(a.start) - ms(b.start) || ms(a.createdAt) - ms(b.createdAt))
  for (const e of sorted) {
    const row = e.planId === plan?.id ? byAction.get(e.actionId) : null
    if (!row) {
      const known = e.planId === plan?.id && actions.some((a) => a.id === e.actionId)
      gains[e.id] = { gain: 0, over: 0, note: known ? 'not scheduled' : 'not in plan' }
      continue
    }
    const before = row.done
    const wasFull = row.counted >= row.max
    const minsBefore = row.mins
    if (e.type === 'timed') {
      row.mins += minutesOf(e, now)
      row.done = Math.floor(row.mins / row.action.stackMins)
    } else row.done += e.quantity
    const counted = Math.min(row.done, row.max)
    const gained = counted - row.counted
    const over = row.done - before - gained
    if (e.type === 'timed') {
      // Each block counts from the minute it was full, like the live score.
      for (let k = 1; k <= gained; k++) {
        climbs.push([(minuteOf(ms(e.start)) + (before + k) * row.action.stackMins - minsBefore) * MINUTE, row.perStack])
      }
    } else if (gained) climbs.push([ms(e.start), gained * row.perStack])
    row.counted = counted
    row.contribution = counted * row.perStack
    gains[e.id] = { gain: gained * row.perStack, over, note: gained ? (over ? `${over} over max` : null) : over || wasFull ? 'over max' : null }
  }
  return { rows, off: actions.filter((a) => !isOn(a, weekday)), score: on.length ? sum(rows.map((r) => r.contribution)) : null, gains, climbs: climbs.sort((a, b) => a[0] - b[0]) }
}

/** When the plan in force changed, as `{ at, title }`. `days` are scored days, oldest first. */
function planChanges(days, versions, switches) {
  const out = []
  let current = days[0]?.plan?.id
  const to = (id, at, day) => {
    if (id === current) return
    current = id
    out.push({ at, title: plansAt(versions, day.end).find((p) => p.id === id)?.title ?? '' })
  }
  for (const day of days) {
    const during = switches.slice(1).filter((s) => s.mode === 'now' && ms(s.at) > day.start && ms(s.at) < day.end)
    to(planIdOn(switches.filter((s) => !during.includes(s)), day), day.start, day)
    for (const s of during) to(planIdOn(switches.slice(0, switches.indexOf(s) + 1), day), ms(s.at), day)
  }
  return out
}

/**
 * Everything the app shows about output, at `now` (ms).
 * `versions`: [{ at, plans }] and `switches`: [{ at, planId, mode, after }], both oldest first.
 * `weekday` replaces today's weekday (debug).
 */
export function runOutput({ entries, versions, switches, now, weekday = null }) {
  const upTo = (minuteOf(now) + 1) * MINUTE - 1 // the whole current minute, like the Power engine
  const days = outputDays(entries, upTo)
  const today = days.at(-1)
  const buckets = new Map(days.map((d) => [d, []]))
  const voided = new Map()
  let i = 0
  const output = entries.filter((e) => isOutput(e) && ms(e.start) <= upTo).sort((a, b) => ms(a.start) - ms(b.start))
  for (const e of output) {
    if (e.voided) {
      // Kept as they were: scored among themselves, with the plan of the moment they were voided.
      const key = `${e.planId}|${e.voidedAt}`
      if (!voided.has(key)) voided.set(key, [])
      voided.get(key).push(e)
      continue
    }
    while (ms(e.start) >= days[i].end) i++
    buckets.get(days[i]).push(e)
  }

  const gains = {}
  const results = []
  for (const [day, list] of buckets) {
    const isToday = day === today
    const plans = plansAt(versions, day.end)
    const plan = plans.find((p) => p.id === planIdOn(switches, day)) ?? null
    const wd = isToday && weekday !== null ? weekday : weekdayOf(day.start)
    const scored = scorePlan(plan, wd, list, now)
    Object.assign(gains, scored.gains)
    results.push({ ...day, plan, weekday: wd, entries: list, ...scored })
  }
  for (const list of voided.values()) {
    const e = list[0]
    const plan = plansAt(versions, ms(e.voidedAt)).find((p) => p.id === e.planId) ?? null
    const day = days.findLast((d) => d.start <= ms(e.start)) ?? today
    const scored = scorePlan(plan, day === today && weekday !== null ? weekday : weekdayOf(day.start), list, now)
    for (const [id, g] of Object.entries(scored.gains)) gains[id] = { ...g, voided: true }
  }

  const live = plansAt(versions, Infinity)
  const current = results.find((r) => r.start === today.start)
  const nextId = switches.at(-1)?.planId
  const began = ms(versions[0]?.at)
  // Days that ended before goal plans existed have no score, rather than a 0 nobody earned.
  const history = results.map((r) => (r.end <= began && !r.entries.length ? { ...r, score: null, before: true } : r))
  return {
    today: current,
    days: results.filter((r) => r === current || r.entries.length),
    history,
    changes: planChanges(history, versions, switches),
    gains,
    plans: live.filter((p) => !p.deletedAt),
    next: nextId && nextId !== current.plan?.id ? live.find((p) => p.id === nextId) ?? null : null,
  }
}
