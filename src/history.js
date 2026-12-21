// Shapes what the two engines already worked out into the three history charts. Nothing is scored here.
import { dayKey } from './format.js'

const MINUTE = 60000
const DAY = 1440
export const CHART = { windowMins: DAY, backDays: 14, top: 130, fitDays: 60 }

/** The last item whose `key` is at or before `at`, or undefined. The list is sorted by it. */
function lastAt(list, at, key) {
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (key(list[mid]) <= at) lo = mid + 1
    else hi = mid
  }
  return list[lo - 1]
}

/** Chart 1: everything by the minute, for the last 14 days (or since the first record). */
function intraday(result, output, nowM) {
  const { days, sleeps } = result
  const first = Math.min(result.since, days[0]?.wake ?? nowM)
  const from = Math.min(nowM - CHART.windowMins, Math.max(nowM - CHART.backDays * DAY, first))
  const recent = days.filter((d) => (d.end ?? nowM) >= from && d.trace.length)

  const power = recent.map((d) => d.trace.map(([m, p]) => [m, p]))
  // While asleep the average holds, as it does on the gauge.
  const avg = recent.map((d, i) => {
    const until = recent[i + 1]?.wake ?? nowM
    const line = d.trace.map(([m, , a]) => [m, a])
    return until > line.at(-1)[0] ? [...line, [until, line.at(-1)[1]]] : line
  })
  // The baseline moves when a day is complete, so at the sleep that ends it.
  const baseline = recent.map((d, i) => {
    const before = days[days.indexOf(d) - 1]
    return [i ? before?.end ?? d.wake : from, d.baseline]
  })
  if (recent.length && result.asleep && days.at(-1)?.end) baseline.push([days.at(-1).end, result.baseline])

  const steps = output.history
    .filter((d) => d.score !== null && Math.min(d.end / MINUTE, nowM) >= from)
    .map((d) => {
      let total = 0
      const line = [[d.start / MINUTE, 0]]
      for (const [at, gain] of d.climbs) line.push([Math.max(d.start, at) / MINUTE, (total += gain)])
      return { from: d.start / MINUTE, to: Math.min(d.end / MINUTE, nowM), line }
    })

  return {
    from, to: nowM, power, avg, baseline, steps,
    wakes: days.map((d) => d.wake).filter((m) => m >= from),
    sleeps: sleeps.map((z) => ({ s: z.s, e: z.e ?? nowM })).filter((z) => z.e > from && z.e > result.since),
    flags: output.changes.map((c) => ({ at: c.at / MINUTE, title: c.title })).filter((c) => c.at >= from && c.at <= nowM),
  }
}

/** Every value at minute `m` of chart 1; null where there is none. */
export function valuesAt(chart, m) {
  const day = lastAt(chart.avg, m, (line) => line[0][0])
  const live = lastAt(chart.power, m, (line) => line[0][0])
  const step = lastAt(chart.steps, m, (s) => s.from)
  return {
    power: live && m <= live.at(-1)[0] ? lastAt(live, m, (p) => p[0])[1] : null,
    avg: day ? lastAt(day, m, (p) => p[0])[1] : null,
    baseline: lastAt(chart.baseline, m, (b) => b[0])?.[1] ?? null,
    output: step && m <= step.to ? lastAt(step.line, m, (p) => p[0])[1] : null,
  }
}

/**
 * Charts 2 and 3: one row per day, oldest first. Output days set the rows; a Power day belongs to the
 * output day it started in (they start together, except on nights with no sleep logged).
 */
function daily(result, output) {
  const rows = []
  let i = 0
  let last = null
  let planId
  for (const d of output.history) {
    const own = []
    while (i < result.days.length && result.days[i].wake < Math.floor(d.end / MINUTE)) own.push((last = result.days[i++]))
    const scored = own.filter((p) => p.n)
    // Awake through the whole day without a sleep: the Power day it's part of.
    const power = scored.length ? scored : last?.n && (last.end ?? Infinity) > d.start / MINUTE ? [last] : []
    if (!power.length && !d.entries.length) continue
    const n = power.reduce((s, p) => s + p.n, 0)
    const rest = !d.before && !d.rows.length
    rows.push({
      start: d.start,
      date: dayKey(d.start),
      avg: n ? power.reduce((s, p) => s + p.avg * p.n, 0) / n : null,
      baseline: (power.at(-1) ?? last)?.baseline ?? 50,
      score: d.score,
      rest,
      actions: d.before ? null : d.rows.length,
      stacks: d.before ? null : d.rows.reduce((s, r) => s + r.avg, 0),
      flag: rows.length && d.plan && planId && d.plan.id !== planId ? d.plan.title : null,
    })
    planId = d.plan?.id ?? planId
  }
  // The newest point is always what the homepage shows.
  if (rows.length) rows.at(-1).baseline = result.baseline
  return rows
}

/** `result` from runEngine and `output` from runOutput, both at `now` (ms). */
export function buildHistory({ result: all, output, now }) {
  // The engine assumes a day before the very first log, to have somewhere to start. It isn't history.
  const result = { ...all, days: all.days.filter((d) => (d.end ?? Infinity) > all.since) }
  return { intraday: intraday(result, output, Math.floor(now / MINUTE)), daily: daily(result, output) }
}

// ---------- Drawing helpers ----------

/** Cuts text to a width, roughly, with an ellipsis. '' when not even two letters fit. */
export function fitText(text, px, perChar = 5.6) {
  const max = Math.floor(px / perChar)
  return text.length <= max ? text : max < 3 ? '' : `${text.slice(0, max - 1).trimEnd()}…`
}

/** Indexes to label so that labels sit at least `gap` px apart. The newest is always one of them. */
export function thinned(count, slot, gap) {
  const every = Math.max(1, Math.ceil(gap / slot))
  const out = []
  for (let i = count - 1; i >= 0; i -= every) out.unshift(i)
  return out
}
