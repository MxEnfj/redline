// Debug: N days of made up but plausible history, for looking at the charts. Goes into the sandbox only.
import { META } from './fixtures.js'
import { defaultPlans, everyDay, withAction } from './output.js'

const between = (r, lo, hi) => Math.round(lo + r() * (hi - lo))

/** `random` returns 0 to 1, like Math.random. Returns raw entries plus the two plan timelines. */
export function fakeHistory(count, now = Date.now(), random = Math.random) {
  const r = random
  const today = new Date(now)
  const entries = []
  let n = 0
  const at = (day, mins) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - day, 0, mins)
  const add = (fields, start, end = null) => {
    if (start > now || (end && end > now)) return
    const iso = start.toISOString()
    entries.push({ id: `fake-${++n}`, start: iso, end: end && end.toISOString(), size: null, createdAt: iso, updatedAt: iso, ...fields })
  }
  const power = (actionId, day, from, mins = null, extra = {}) => {
    const [emoji, name, type] = META[actionId]
    add({ actionId, emoji, name, type, ...extra }, at(day, from), mins === null ? null : at(day, from + mins))
  }
  const output = (plan, a, day, from, amount, extra = {}) => {
    const timed = a.type === 'timed'
    add({
      kind: 'output', actionId: a.id, planId: plan.id, name: a.name, emoji: a.emoji, type: a.type,
      quantity: timed ? null : amount, voided: false, voidedAt: null, ...extra,
    }, at(day, from), timed ? at(day, from + amount * a.stackMins) : null)
  }

  // Freelance first, one more action a quarter in, then a second plan with Sundays off, started mid-day.
  const [freelance] = defaultPlans()
  const extra = { id: 'fake-posts', emoji: '📣', name: 'Write a post', description: '', type: 'counted', stackMins: null, min: 0, avg: 1, max: 2, days: everyDay() }
  const bigger = { ...freelance, actions: withAction(freelance.actions, extra) }
  const weekdays = everyDay().map((d, i) => ({ ...d, on: i !== 6 }))
  const launch = {
    id: 'fake-launch', title: 'Product launch', description: '', weightMode: 'average', deletedAt: null,
    actions: [
      ['build', '🛠️', 'Build a feature', 'timed', 60, 1, 3, 5], ['calls', '📞', 'Customer calls', 'counted', null, 0, 2, 4],
      ['demo', '🎬', 'Record a demo', 'counted', null, 0, 1, 2], ['outreach', '✉️', 'Outreach emails', 'counted', null, 2, 5, 8],
    ].map(([id, emoji, name, type, stackMins, min, avg, max]) => ({ id: `fake-${id}`, emoji, name, description: '', type, stackMins, min, avg, max, days: weekdays, weight: 25 })),
  }
  const grows = Math.round(count * 0.75)
  const switches = Math.round(count * 0.4)
  const switchAt = at(switches, 13 * 60).toISOString()
  const planVersions = [
    { at: at(count, 0).toISOString(), plans: [freelance] },
    { at: at(grows, 5).toISOString(), plans: [bigger] },
    { at: at(switches, 5).toISOString(), plans: [bigger, launch] },
  ]
  const planSwitches = [
    { at: at(count, 0).toISOString(), planId: freelance.id, mode: 'now', after: null },
    { at: switchAt, planId: launch.id, mode: 'now', after: at(switches, 8 * 60).toISOString() },
  ]

  let form = 0.45 // how well things are going, 0 to 1: drifts, and creeps up over time
  for (let day = count; day >= 0; day--) {
    form = Math.min(1, Math.max(0.05, form + (r() - 0.47) * 0.25))
    const wake = between(r, 420, 540)
    power('sleep', day, wake - between(r, 390 + form * 90, 480 + form * 80), null)
    const night = entries.at(-1)
    if (night?.actionId === 'sleep' && at(day, wake) <= now) night.end = at(day, wake).toISOString()
    else if (night?.actionId === 'sleep') entries.pop()

    power('coffee', day, wake + 30)
    if (r() < 0.4) power('coffee', day, wake + 330)
    for (const m of [40, 300, 660]) power('meal', day, wake + m + between(r, 0, 40), null, { size: r() < 0.2 ? 'big' : 'average' })
    power('work', day, wake + 75, between(r, 90, 190))
    power('work', day, wake + 380, between(r, 60, 200))
    if (r() < form) power('nap', day, wake + 345, between(r, 15, 35))
    if (r() < 0.35) power('exercise', day, wake + 600, null, { size: r() < 0.3 ? 'small' : 'average' })
    if (r() > form) power('distraction', day, wake + 620, between(r, 40, 140))
    if (r() < 0.4 + form / 2) power('journaling', day, 21 * 60, 15)

    // Most days land under that day's Power, about one in ten is a push well past it.
    const push = r() < 0.1
    const weekday = (at(day, 720).getDay() + 6) % 7
    const log = (plan, from, to, voided) => {
      for (const a of plan.actions) {
        if (!a.days[weekday].on) continue
        const aim = a.avg * (0.05 + form * 0.4 + r() * 0.12)
        const stacks = push ? a.max : Math.floor(aim) + (r() < aim % 1 ? 1 : 0)
        const timed = a.type === 'timed'
        for (let k = 0; k < stacks; k++) {
          const start = from + ((to - from) * (k + r() * 0.7)) / stacks
          output(plan, a, day, Math.round(start), 1, voided ? { voided: true, voidedAt: switchAt } : {})
          if (timed && r() < 0.3) power('work', day, Math.round(start), a.stackMins)
        }
      }
    }
    const from = wake + 90
    if (day > switches) log(day > grows ? freelance : bigger, from, wake + 660)
    else if (day === switches) {
      log(bigger, from, 770, true)
      log(launch, 800, 1260)
    } else log(launch, from, wake + 680)
  }
  return { entries, planVersions, planSwitches }
}
