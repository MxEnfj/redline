// Where the time went, worked out from the timers in the log. Nothing here is stored.
// Every minute belongs to one thing: with several timers running, the one started last. So a nap inside a
// work session counts as nap, and a timer left on overnight doesn't take the sleep's hours.

const MINUTE = 60000
const DAY = 1440
export const TOP = 7

const minute = (iso) => Math.floor(Date.parse(iso) / MINUTE)
const midnight = (m, plus = 0) => {
  const d = new Date(m * MINUTE)
  return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime() / MINUTE)
}

/** Splits the timeline into `{ s, e, id }` pieces that never overlap, in order. */
function pieces(timers) {
  const starts = [...timers].sort((a, b) => a.s - b.s || a.i - b.i)
  const cuts = [...new Set(timers.flatMap((t) => [t.s, t.e]))].sort((a, b) => a - b)
  const out = []
  let open = []
  let next = 0
  for (let k = 0; k < cuts.length - 1; k++) {
    while (next < starts.length && starts[next].s <= cuts[k]) open.push(starts[next++])
    open = open.filter((t) => t.e > cuts[k])
    if (open.length) out.push({ s: cuts[k], e: cuts[k + 1], id: open.at(-1).id })
  }
  return out
}

const sorted = (byId) => [...byId].map(([id, mins]) => ({ id, mins })).sort((a, b) => b.mins - a.mins || (a.id < b.id ? -1 : 1))

/**
 * `{ days, all, things }` at `now` (ms), or null when nothing is logged. `days` are calendar days, newest
 * first: `{ start, items, untracked, left, total }` in minutes, adding up to the day. `all` is everything
 * since the first log. `things` holds each id's name, icon and colour slot (in the order they first appeared).
 */
export function timeUse(entries, now) {
  const nowM = Math.floor(now / MINUTE)
  const log = entries.filter((e) => minute(e.start) <= nowM).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
  if (!log.length) return null
  const first = minute(log[0].start)
  const things = new Map()
  const timers = []
  for (const [i, e] of log.entries()) {
    if (e.type !== 'timed') continue
    const s = minute(e.start)
    const end = e.end && minute(e.end) <= nowM ? minute(e.end) : nowM
    things.set(e.actionId, { slot: things.get(e.actionId)?.slot ?? things.size, name: e.name, emoji: e.emoji })
    if (end > s) timers.push({ id: e.actionId, s, e: end, i })
  }

  const days = []
  for (let from = midnight(first); from <= nowM; from = midnight(from, 1)) days.push({ start: from, end: midnight(from, 1), since: Math.max(from, first), byId: new Map() })
  const all = new Map()
  const add = (map, id, mins) => map.set(id, (map.get(id) ?? 0) + mins)
  let d = 0
  for (const p of pieces(timers)) {
    add(all, p.id, p.e - p.s)
    while (days[d].end <= p.s) d++
    for (let k = d; k < days.length && days[k].start < p.e; k++) add(days[k].byId, p.id, Math.min(p.e, days[k].end) - Math.max(p.s, days[k].start))
  }
  const finish = (byId, elapsed, left) => {
    const items = sorted(byId)
    return { items, untracked: elapsed - items.reduce((sum, x) => sum + x.mins, 0), left, total: elapsed + left }
  }
  return {
    things,
    // The first day only starts counting at the first log.
    days: days.map((x) => ({ start: x.start * MINUTE, ...finish(x.byId, Math.min(x.end, nowM) - x.since, Math.max(0, x.end - nowM)) })).reverse(),
    all: { ...finish(all, nowM - first, 0), perDay: DAY / Math.max(1, nowM - first) },
  }
}

/**
 * What a chart shows: the 7 longest, the rest as "Other", then untracked time and what's left of the day.
 * Colour slots stay with the thing; one only moves when two on the same chart would share it.
 */
export function slicesOf(bucket, things) {
  const top = bucket.items.slice(0, TOP)
  const taken = new Set()
  const slots = new Map()
  for (const { id } of [...top].sort((a, b) => things.get(a.id).slot - things.get(b.id).slot)) {
    let slot = things.get(id).slot % TOP
    while (taken.has(slot)) slot = (slot + 1) % TOP
    taken.add(slot)
    slots.set(id, slot)
  }
  const other = bucket.items.slice(TOP).reduce((s, x) => s + x.mins, 0)
  return [
    ...top.map((x) => ({ ...x, kind: 'thing', slot: slots.get(x.id), name: things.get(x.id).name, emoji: things.get(x.id).emoji })),
    { id: ':other', kind: 'other', name: 'Other', mins: other },
    { id: ':untracked', kind: 'untracked', name: 'Untracked', mins: bucket.untracked },
    { id: ':left', kind: 'left', name: 'Left in the day', mins: bucket.left },
  ].filter((x) => x.mins > 0).map((x) => ({ ...x, share: x.mins / bucket.total }))
}
