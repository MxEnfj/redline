// The "Why?" behind a Power change: how many points each cause added or took away.
// Effects shrink each other, so they can't simply be added up. Instead the forecast is walked minute by
// minute, and each change is charged with the Power it moved at that moment. The lines always add up to the net.
import { applyStep, byArrival } from './engine.js'

// [when it pushes Power down, when it lets Power back up]
const LABELS = {
  clock: ['Body clock', 'Body clock easing'],
  coffee: ['Coffee wearing off', 'Coffee crash passing'],
  full: ['Big meal dip', 'Meal dip passing'],
  relief: ['Meal relief wearing off', 'Meal relief'],
  napped: ['Nap boost wearing off', 'Nap boost'],
  journaled: ['Journaling boost wearing off', 'Journaling boost'],
  small: ['Exercise boost wearing off', 'Exercise boost'],
  mood: ['Good mood wearing off', 'Low mood passing'],
  distracted: ['Distraction piling up', 'Distraction draining'],
  workFatigue: ['Work fatigue building', 'Work fatigue recovering'],
  hungry: ['Getting hungry', 'Hunger passing'],
  mental: ['Mental load building', 'Mental load clearing'],
  sleepDebt: ['Sleep debt', 'Sleep debt clearing'],
}

const idOf = (s) => s.group ?? s.kind ?? s.key
function label(id, step, before, after, points) {
  if (id === 'chain') return points > 0 ? 'Soreness easing' : after < 0 ? 'Exercise boost gone, now sore' : 'Exercise boost wearing off'
  if (LABELS[id]) return LABELS[id][points < 0 ? 0 : 1]
  if (points < 0) return before > 0 && after < before ? `${step.name} wearing off` : step.name
  return before < 0 ? `${step.name} passing` : step.name
}

const powerOf = (peak, steps, K) => [...steps].sort(byArrival).reduce((p, s) => applyStep(p, s, K), peak)

/** Whole numbers that add up to `total` exactly, each as close as possible to its real value. */
export function roundTo(values, total) {
  const out = values.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = values.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0])
  for (let k = 0; left > 0 && order.length; k++, left--) out[order[k % order.length][1]]++
  return out
}

const byImpact = (a, b) => Math.abs(b.points) - Math.abs(a.points)

/** What moved Power between the first and last of `minutes` ([minute, steps] pairs), which sums to `net`. */
export function whyChange({ peak, K, minutes, net }) {
  const causes = new Map()
  let current = new Map(minutes[0][1].map((s) => [s.key, s]))
  let power = powerOf(peak, current.values(), K)
  for (const [m, steps] of minutes.slice(1)) {
    const next = new Map(steps.map((s) => [s.key, s]))
    for (const key of new Set([...current.keys(), ...next.keys()])) {
      const was = current.get(key)
      const is = next.get(key)
      if (was && is && was.value === is.value && was.at === is.at) continue
      if (is) current.set(key, is)
      else current.delete(key)
      const now = powerOf(peak, current.values(), K)
      const id = idOf(is ?? was)
      const c = causes.get(id) ?? { id, step: was ?? is, before: was?.value ?? 0, points: 0, times: [] }
      c.points += now - power
      c.after = is?.value ?? 0
      c.times.push(m)
      causes.set(id, c)
      power = now
    }
  }
  const list = [...causes.values()]
  const points = roundTo(list.map((c) => c.points), net)
  return list
    .map((c, i) => ({
      id: c.id, emoji: c.step.emoji, name: label(c.id, c.step, c.before, c.after, points[i]),
      points: points[i], at: c.times.at(-1), gradual: new Set(c.times).size > 1,
    }))
    .filter((c) => c.points)
    .sort(byImpact)
}

/** How a single Power value came to be: the points each active step takes from or adds to the sleep peak. */
export function whyLevel({ peak, steps, power }) {
  const points = roundTo(steps.map((s) => s.after - s.before), power - peak)
  return steps.map((s, i) => ({ id: s.key, emoji: s.emoji, name: s.name, points: points[i] })).filter((c) => c.points).sort(byImpact)
}
