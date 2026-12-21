// The forecaster: the scoring engine replayed forward from now, assuming nothing new gets logged.
import { DEFAULT_K, MINUTE, simulate } from './engine.js'
import { whyChange, whyLevel } from './why.js'

/** Every number to tune in one place. The debug menu edits a copy of it, in memory. */
export const FORECAST = {
  sleepTime: 120, // minutes after midnight: 02:00
  sleepMins: 540, // assumed sleep length, until real wake times replace it
  hourDrop: 5, // "!" 1: Power falls by more than this within the next hour
  windowMins: 120, // the "Next 2h" window
  windowDrop: 20, // "!" 2: Power falls by more than this at some point in that window
  morningGap: 20, // "!" 3: tomorrow morning is this far below the baseline
  recoverWithin: 20, // recovered = back within this many points of where the drop started
  holdMins: 30, // ...and staying there this long, so a blip on the way down doesn't count
}

// A sleep time this soon after waking belongs to the night just slept, not the coming one.
const MIN_AWAKE = 120
const stoppable = (r) => r.entry.actionId === 'work' || r.entry.actionId === 'distraction'

/** The first sleep time after `wakeM`, in local time. */
export function bedtimeAfter(wakeM, sleepTime) {
  const wake = new Date(wakeM * MINUTE)
  for (let d = 0; ; d++) {
    const m = Math.floor(new Date(wake.getFullYear(), wake.getMonth(), wake.getDate() + d, 0, sleepTime).getTime() / MINUTE)
    if (m >= wakeM + MIN_AWAKE) return m
  }
}

const endOf = (r) => ({ kind: 'end', entry: r.entry, action: r.action, s: r.s })
const rounded = (curve) => curve.map(([m, p]) => [m, Math.round(p)])

/** The lowest (dir -1) or highest (dir 1) point, first minute it is reached. */
const extreme = (points, dir) => points.reduce((best, p) => ((p[1] - best[1]) * dir > 0 ? p : best))
const average = (points) => Math.round(points.reduce((sum, p) => sum + p[1], 0) / points.length)

/** Power one hour after waking, having gone to bed at `bedM` (or already asleep since `bedM`). */
function morning(state, { bedM, wakeM, asleep, running, K }) {
  const events = {}
  const at = (m, list) => (events[m] = [...(events[m] ?? []), ...list])
  // Going to bed ends whatever is still running.
  at(state.m, asleep ? running.map(endOf) : [])
  if (!asleep) at(Math.max(bedM, state.m), [...running.map(endOf), { kind: 'sleepStart' }])
  at(wakeM, Array.from({ length: asleep ? state.sleeping : 1 }, () => ({ kind: 'sleepEnd', z: { s: bedM, e: wakeM } })))
  const { curve, steps, state: awake } = simulate(state, { until: wakeM + 60, events, K })
  if (!curve.length) return null
  const power = Math.round(curve.at(-1)[1])
  const { peak, sleepMins } = awake.day
  return { at: wakeM + 60, power, why: { start: { sleepMins, peak }, lines: whyLevel({ peak, steps: steps.at(-1)[1], power }), total: power } }
}

/**
 * `result` comes from runEngine. `force` overrides the three conditions for testing (true, false or null).
 * Minutes are absolute (ms / 60000); Power values are the rounded ones shown on screen.
 */
export function forecast({ result, baseline, K = DEFAULT_K, config = FORECAST, force = [] }) {
  const { nowM, resume, running } = result
  const c = config
  const base = Math.round(baseline)
  const others = running.filter((r) => r.entry.actionId !== 'sleep')
  const pick = (i, fires) => force[i] ?? fires

  const finish = (rest, first, second, tomorrow) => {
    const gap = tomorrow ? tomorrow.power - base : 0
    const conditions = [pick(0, first), pick(1, second), pick(2, gap < -c.morningGap)]
    return {
      ...rest, nowM, baseline: base, conditions,
      marks: conditions.filter(Boolean).length,
      morning: tomorrow && { ...tomorrow, gap, warn: conditions[2] },
    }
  }

  if (result.asleep) {
    const since = resume.sleepingSince
    const tomorrow = resume.sleeping
      ? morning(resume, { bedM: since, wakeM: Math.max(since + c.sleepMins, resume.m), asleep: true, running: others, K })
      : null
    return finish({ asleep: true, curve: [], window: null, troughs: [], red: null, sleepM: null, past: false }, false, false, tomorrow)
  }

  const sleepM = bedtimeAfter(result.wake, c.sleepTime)
  // Up past the sleep time: show the next window anyway, and count tonight's sleep from now.
  const past = sleepM <= nowM
  const endM = past ? nowM + c.windowMins : sleepM - 1
  const p0 = Math.round(result.breakdown.power)
  const main = simulate(resume, { until: endM, K })
  const curve = [[nowM, p0], ...rounded(main.curve)]
  const mainSteps = [[nowM, result.breakdown.steps], ...main.steps]
  /** What moves Power between two minutes of a forecast that starts now. */
  const why = (points, steps, from, to) => {
    const net = points[to - nowM][1] - points[from - nowM][1]
    return { lines: whyChange({ peak: result.breakdown.peak, K, minutes: steps.slice(from - nowM, to - nowM + 1), net }), net, from, to }
  }
  const windowEnd = Math.min(nowM + c.windowMins, endM)
  const upTo = (points, m) => points.slice(0, m - nowM + 1)
  // The forecast already nets gains against losses, so its lowest point is the biggest net drop.
  const fires = (points, mins, drop) => p0 - extreme(upTo(points, Math.min(nowM + mins, endM)), -1)[1] > drop

  /** How a drop from `from` Power at `startM`, bottoming out at `lowM`, gets better with nothing new logged. */
  const recovery = (from, startM, lowM) => {
    const target = from - c.recoverWithin
    const back = curve.find(([m, p], i) => m > lowM && p >= target && curve.slice(i, i + c.holdMins).every(([, q]) => q >= target))
    if (back) return { type: 'clock', at: back[0] }
    const { state } = simulate(resume, { until: lowM, K })
    const then = (events) =>
      simulate(state, { until: endM, events: { [state.m]: events }, K }).curve.some(([, p]) => Math.round(p) >= target)
    if (others.length && then(others.map(endOf))) return { type: 'stop' }
    // Hunger that set in during the drop lasts until a meal, not until sleep.
    if (state.hungry?.at >= startM && then([{ kind: 'instant', entry: { id: null, actionId: 'meal', type: 'sized', size: 'average' } }])) return { type: 'eat' }
    return { type: 'sleep' }
  }

  const first = fires(curve, 60, c.hourDrop)
  const second = fires(curve, c.windowMins, c.windowDrop)
  const warn = pick(0, first) || pick(1, second)

  /** What a stretch of the forecast does, for one line of text. */
  const describe = (points, preferDrop) => {
    const low = extreme(points, -1)
    const high = extreme(points, 1)
    const drop = p0 - low[1]
    const rise = high[1] - p0
    const kind = preferDrop ? (drop > 0 ? 'down' : rise > 0 ? 'up' : 'flat') : rise > 0 ? 'up' : drop > 0 ? 'down' : 'flat'
    return { kind, drop, by: kind === 'up' ? high[0] : low[0], to: kind === 'up' ? high[1] : low[1], average: average(points) }
  }
  const withRecovery = (d) => ({ ...d, recovery: d.kind === 'down' && d.drop > c.recoverWithin ? recovery(p0, nowM, d.by) : null })

  const inWindow = upTo(curve, windowEnd)
  const window = { end: windowEnd, warn, clipped: windowEnd < nowM + c.windowMins, ...withRecovery(describe(inWindow, true)), stop: null }
  const timers = others.filter(stoppable)
  // The breakdown covers the change the card shows; a calm card gets the whole window.
  const shown = (d) => (d.kind === 'flat' ? windowEnd : d.by)
  window.why = why(curve, mainSteps, nowM, (warn && window.kind === 'down') || timers.length ? shown(window) : windowEnd)
  if (timers.length) {
    const stopped = simulate(resume, { until: windowEnd, events: { [resume.m]: timers.map(endOf) }, K })
    const points = [[nowM, p0], ...rounded(stopped.curve)]
    const stop = describe(points, false)
    window.stop = { ...stop, why: why(points, [[nowM, result.breakdown.steps], ...stopped.steps], nowM, shown(stop)), warn: stop.kind === 'down' && (fires(points, 60, c.hourDrop) || fires(points, c.windowMins, c.windowDrop)) }
  }

  // The part of the line drawn in red: from the last minute before the fall to its lowest point.
  let red = null
  if (first || second) {
    const points = upTo(curve, second ? windowEnd : Math.min(nowM + 60, endM))
    const low = extreme(points, -1)
    const from = points.filter(([m, p]) => m < low[0] && p >= p0).at(-1)
    red = [from[0], low[0]]
  }

  // Later drops deeper than the limit inside any stretch as long as the window. One the window already warns about is skipped.
  const troughs = []
  let after = 0 // the high has to come after the previous trough
  for (let i = 1; i < curve.length; i++) {
    const [m, p] = curve[i]
    let high = curve[i]
    for (let k = i - 1; k >= Math.max(after, i - c.windowMins); k--) if (curve[k][1] > high[1]) high = curve[k]
    if (high[1] - p <= c.windowDrop) continue
    let low = curve[i]
    let j = i
    for (; j < curve.length && curve[j][1] < high[1] - c.recoverWithin; j++) if (curve[j][1] < low[1]) low = curve[j]
    if (low[0] > windowEnd && !(second && m <= windowEnd)) {
      const start = high[0] + 1
      troughs.push({ start, drop: high[1] - low[1], low: low[1], lowAt: low[0], recovery: recovery(high[1], start, low[0]), why: why(curve, mainSteps, high[0], low[0]) })
    }
    i = after = j
  }

  const bedM = past ? nowM : sleepM
  const tomorrow = morning(past ? resume : main.state, { bedM, wakeM: bedM + c.sleepMins, running: others, K })
  return finish({ asleep: false, curve, power: p0, window, troughs, red, sleepM, past }, first, second, tomorrow)
}
